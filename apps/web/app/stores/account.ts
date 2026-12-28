import type { Account, SavedPlace } from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePersisted } from '~/composables/usePersistedRef'
import { forgetAnswers } from '~/composables/useServiceWorker'
import { readDashboard, useDashboardStore } from '~/stores/dashboard'
import { readPlaces, usePlacesStore } from '~/stores/places'
import { isSettings, useSettingsStore } from '~/stores/settings'
import {
  type Content,
  type Copy,
  NOTHING_SHARED,
  type Shared,
  isUnsaved,
  sameLayout,
  samePlaces
} from '~/utils/account-sync'
import { type ApiFailure, apiGet, asFailure } from '~/utils/api'
import { locked } from '~/utils/locked'

export const ACCOUNT_KEY = 'weatherhub:account:v1'

/** Left in the browser by a sign-in: the session's cookie is not for scripts to see. */
interface Marker {
  id: string
  /**
   * What the browser and the account last had in common. null while the
   * browser is being cleared of an account: if that was cut short, the list
   * here is nobody's change and must not reach any account.
   */
  copy: StoredCopy | null
}
/** The common layout is kept with the layout itself: see stores/dashboard.ts. */
type StoredCopy = { shared: Omit<Shared, 'dashboard'>; sent: Copy['sent'] }

/** What to tell the person about their list, until they close it. */
export type AccountNotice =
  /**
   * A first sign-in here joined the two lists; `dropped` did not fit, and the
   * dashboard made here was `replaced` by the account's.
   */
  | { kind: 'joined'; added: number; dropped: SavedPlace[]; replaced: boolean }
  /** The session had ended before the last changes could be saved. */
  | { kind: 'lost' }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function readCopy(value: unknown): StoredCopy | null {
  if (!isObject(value) || !isObject(value.shared) || !isVersion(value.shared.version)) return null
  const { version, places, settings } = value.shared
  const { sent } = value
  return {
    shared: {
      version,
      places: readPlaces(places),
      settings: isSettings(settings) ? settings : null
    },
    sent:
      isObject(sent) &&
      typeof sent.saveId === 'string' &&
      isVersion(sent.version) &&
      isSettings(sent.settings)
        ? {
            saveId: sent.saveId,
            version: sent.version,
            places: readPlaces(sent.places),
            settings: sent.settings,
            ...(Array.isArray(sent.dashboard) ? { dashboard: readDashboard(sent.dashboard) } : {})
          }
        : null
  }
}

const readMarker = (value: unknown): Marker | null =>
  isObject(value) && typeof value.id === 'string'
    ? { id: value.id, copy: readCopy(value.copy) }
    : null

function isAccount(value: unknown): value is Account {
  const v = value as Partial<Record<keyof Account, unknown>> | null | undefined
  return (
    typeof v?.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.email === 'string' &&
    typeof v.createdAt === 'string' &&
    (v.image === null || typeof v.image === 'string')
  )
}

const anything = (value: unknown): value is unknown => (void value, true)

/**
 * Who is signed in. Only the browser knows: the pages are the same for
 * everyone. Without the marker (weatherhub:account:v1) nothing asks the API,
 * so a guest sends no request about an account.
 */
export const useAccountStore = defineStore('account', () => {
  const places = usePlacesStore()
  const settings = useSettingsStore()
  const dashboard = useDashboardStore()
  const stored = usePersisted<unknown>(ACCOUNT_KEY, null, anything)
  const marker = computed(() => readMarker(stored.state.value))
  const account = shallowRef<Account | null>(null)
  const loading = ref(false)
  /** Why it is not known who is signed in; says nothing about being signed out. */
  const failure = shallowRef<ApiFailure | null>(null)
  const notice = shallowRef<AccountNotice | null>(null)
  /** Tells the photo of one person from that of the next. */
  let photo = ''
  /** Whose places and settings these are, as far as this browser knows. */
  const id = computed(() => marker.value?.id ?? null)
  watch(id, (now) => (dashboard.user = now), { immediate: true, flush: 'sync' })
  /** Someone signed in here and has not signed out since. */
  const signedIn = computed(() => id.value !== null)
  /** The account is known to have the list as it is here: not while a change waits to be saved. */
  const listSaved = computed(() => {
    const copy = marker.value?.copy
    return !!copy && samePlaces(places.places, copy.shared.places)
  })
  /** The same of the dashboard. */
  const dashboardSaved = computed(
    () => !!marker.value?.copy && sameLayout(dashboard.tiles, dashboard.shared)
  )

  /** Everything as the storage has it now, whatever this tab has missed. */
  function reread(): { copy: Copy | null; local: Content } {
    stored.reread()
    places.reread()
    settings.reread()
    dashboard.reread()
    const copy = marker.value?.copy
    return {
      copy: copy ? { ...copy, shared: { ...copy.shared, dashboard: dashboard.shared } } : null,
      local: { places: places.places, settings: settings.current, dashboard: dashboard.tiles }
    }
  }

  const write = (next: Marker | null) => (stored.state.value = next)

  function setCopy({ shared: { dashboard: layout, ...shared }, sent }: Copy) {
    if (!marker.value) return
    dashboard.setShared(layout)
    write({ id: marker.value.id, copy: { shared, sent } })
  }

  /**
   * Takes everything of an account out of this browser but the units and the
   * theme, for `next` or for a guest. Call it inside `locked`.
   */
  function forget(next: string | null, { tellOfLost = false } = {}) {
    const { copy, local } = reread()
    if (copy) notice.value = tellOfLost && isUnsaved(copy, local) ? { kind: 'lost' } : null
    if (marker.value) write({ id: marker.value.id, copy: null })
    places.clear()
    dashboard.clear()
    begin(next)
  }

  /** From here on the list and the dashboard belong to `next`; what is on them is new to the account. */
  function begin(next: string | null) {
    const { dashboard: _, ...shared } = NOTHING_SHARED
    write(next === null ? null : { id: next, copy: { shared, sent: null } })
    dashboard.claim()
  }

  let asking: Promise<void> | null = null

  /** Asks who is signed in; also right after a sign-in, before there is a marker. */
  function load(): Promise<void> {
    asking ??= ask().finally(() => (asking = null))
    return asking
  }

  async function ask(again = false): Promise<void> {
    loading.value = true
    failure.value = null
    const before = id.value
    const answer = await apiGet<unknown>('/api/account', {}).catch((error: unknown) => error)
    // Another tab signed in or out meanwhile: this answer may be from before that.
    if (id.value !== before) return ask(again)

    if (!isAccount(answer)) {
      const why = asFailure(answer)
      // Only this answer means signed out; an outage or a firewall must not.
      const signedOut = why.code === 'not_signed_in'
      // The same person may have signed in again in another tab while this one
      // waited, which leaves the marker as it was: only a second no counts.
      if (signedOut && before !== null && !again) return ask(true)
      if (!signedOut) failure.value = why
      else if (before !== null && !(await settle(before, () => forget(null, { tellOfLost: true }))))
        return ask(again)
      loading.value = false
      return
    }

    if (answer.id !== before || !marker.value?.copy) {
      const settled = await settle(before, () => {
        if (before === null) begin(answer.id)
        else forget(answer.id, { tellOfLost: answer.id !== before })
      })
      if (!settled) return ask(again)
    }
    // One address serves everyone's photo: with a new name for each person, or
    // the browser may show the last one's from its memory. A random name,
    // because web servers write addresses to their logs.
    if (account.value?.id !== answer.id) photo = crypto.randomUUID()
    const image = answer.image && `${answer.image}?of=${photo}`
    account.value = { ...answer, image }
    loading.value = false
  }

  /** Why a request about the account did not work. When it is not signed in any more, asks who is. */
  function explain(error: unknown): ApiFailure {
    const why = asFailure(error)
    if (why.code === 'not_signed_in' || why.code === 'account_mismatch') void load()
    return why
  }

  /** Changes whose list this is, unless another tab was first. */
  const settle = (before: string | null, change: () => void): Promise<boolean> =>
    locked(() => {
      stored.reread()
      if (id.value !== before) return false
      change()
      return true
    })

  // The marker is read once the page has hydrated, and follows other tabs.
  watch(
    id,
    (now, before) => {
      // The forecasts kept for offline tell which places were on the list.
      if (before) void forgetAnswers()
      failure.value = null
      if (now === (account.value?.id ?? null)) return
      account.value = null
      if (now !== null) void load()
    },
    { immediate: true }
  )

  return {
    account,
    id,
    signedIn,
    listSaved,
    dashboardSaved,
    loading,
    failure,
    notice,
    load,
    explain,
    reread,
    setCopy,
    forget
  }
})
