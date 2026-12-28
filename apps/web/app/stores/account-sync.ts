import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useAccountStore } from '~/stores/account'
import { readDashboard, useDashboardStore } from '~/stores/dashboard'
import { readPlaces, usePlacesStore } from '~/stores/places'
import { isSettings, useSettingsStore } from '~/stores/settings'
import { isRefused } from '~/utils/account'
import {
  type Remote,
  type Save,
  confirm,
  isUnsaved,
  mustReadFirst,
  nextSave,
  receive,
  sameContent
} from '~/utils/account-sync'
import { ApiFailure, apiGet, apiSend, asFailure } from '~/utils/api'
import { locked } from '~/utils/locked'

/** A few clicks in a row become one save. */
const SAVE_DELAY = 1_000
/** Coming back to the tab asks for the other devices' changes, but not every time. */
const READ_AGAIN_AFTER = 30_000
const RETRY_AFTER = 60_000
/** Two devices saving at once: each lost turn costs a read and a save. */
const MAX_LOST = 5

function readData(value: unknown): Remote | null {
  const v = value as Partial<Record<keyof Remote, unknown>> | null | undefined
  if (typeof v?.accountId !== 'string' || typeof v.version !== 'number') return null
  if (!Array.isArray(v.saves) || !Array.isArray(v.places)) return null
  return {
    accountId: v.accountId,
    version: v.version,
    places: readPlaces(v.places),
    settings: isSettings(v.settings) ? v.settings : null,
    ...(v.dashboard === undefined ? {} : { dashboard: readDashboard(v.dashboard) }),
    saves: v.saves.filter((save) => typeof save === 'string')
  }
}

/** How the account last went away in this tab; `unknown`: perhaps deleted. */
export type AccountEnd = 'signedOut' | 'everywhere' | 'deleted' | 'unknown'

/**
 * Keeps the places, settings and dashboard of this browser the same as the account's:
 * reads at the start and on coming back to the tab, saves after each change.
 * Without a network the changes wait in the browser. The rules are in
 * utils/account-sync.ts.
 */
export const useAccountSyncStore = defineStore('account-sync', () => {
  const account = useAccountStore()
  const places = usePlacesStore()
  const settings = useSettingsStore()
  const dashboard = useDashboardStore()

  const syncing = ref(false)
  /** Why the last try did not work; the changes are still in the browser. */
  const failure = shallowRef<ApiFailure | null>(null)
  const ended = ref<AccountEnd | null>(null)
  /** A deletion got no clear answer: if the account goes away now, that may be why. */
  let perhapsDeleted = false
  /** The note about the first join is for once, also when the save after it has to wait. */
  let told = false
  let readAt = 0
  /** Whose data that was. */
  const readFor = ref<string | null>(null)
  /** This tab knows what the account on the page has: what is not here is not there either. */
  const hasRead = computed(() => account.id !== null && readFor.value === account.id)
  /** The API was rolled back to one that keeps no dashboard. */
  let noDashboard = false
  /** Until when the API asked to be left alone (Retry-After). */
  let waitUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  /** False: meanwhile the browser is someone else's, or no one's. */
  function join(remote: Remote): boolean {
    const cutShort = !account.reread().copy
    if (account.id !== remote.accountId) return false
    // A tab was closed halfway through clearing the browser: done here.
    if (cutShort) account.forget(remote.accountId)
    const { copy, local } = account.reread()
    if (!copy) return false
    const first = copy.shared.version === 0 && !told
    const joined = receive(copy, local, remote)
    // The list first: cut short, the join is simply done again. The same as
    // before is left alone: it would look like a change, to be saved again.
    if (!sameContent(joined.local, local)) {
      places.replace(joined.local.places)
      settings.current = joined.local.settings
    }
    dashboard.replace(joined.local.dashboard, joined.copy.shared.dashboard)
    account.setCopy(joined.copy)
    noDashboard = remote.dashboard === undefined
    const { added, dropped, replaced } = joined
    if ((first && added > 0) || dropped.length > 0 || replaced) {
      told = true
      // Another round may have news before the first has been read.
      const before = account.notice?.kind === 'joined' ? account.notice : null
      account.notice = {
        kind: 'joined',
        added: first ? added : (before?.added ?? 0),
        dropped: dropped.length > 0 ? dropped : (before?.dropped ?? []),
        replaced: replaced || (before?.replaced ?? false)
      }
    }
    return true
  }

  /** Sends one save; gives the version it made. */
  async function send(accountId: string, save: Save, again: boolean): Promise<number> {
    try {
      const answer = await apiSend<{ version?: unknown } | null>('PUT', '/api/account/data', {
        body: { accountId, ...save },
        keepalive: true
      })
      const version = answer?.version
      if (version !== save.version + 1) throw new ApiFailure('unknown')
      return version
    } catch (error) {
      const { kind } = asFailure(error)
      // The API will never take this one, or it did not get that far: it must
      // not block the next. Sent before, it may have got through that time.
      if (kind === 'invalid' || (kind === 'blocked' && !again)) {
        const { copy } = account.reread()
        if (copy && account.id === accountId) account.setCopy({ ...copy, sent: null })
      }
      throw error
    }
  }

  /** One read and one save, as needed. False: someone else is signed in, or no one. */
  async function round(read: boolean): Promise<boolean> {
    let lost = 0
    while (lost < MAX_LOST) {
      const { copy: before, local: here } = account.reread()
      const accountId = account.id
      if (accountId === null) return true
      // Also before the first save for each account in this tab: only an answer
      // tells what the API keeps, and what is in the account by now.
      if (!before || readFor.value !== accountId) read = true
      // An API that keeps no dashboard gets none, so there is nothing to ask about.
      if (before && !noDashboard && mustReadFirst(before, here)) read = true
      try {
        if (read) {
          const remote = readData(await apiGet<unknown>('/api/account/data', {}))
          if (!remote) throw new ApiFailure('unknown')
          if (remote.accountId !== accountId) return false
          if (!join(remote)) return true
          readAt = Date.now()
          readFor.value = accountId
          perhapsDeleted = false
          read = false
        }
        const { copy, local } = account.reread()
        if (account.id !== accountId) return true
        const save = copy && nextSave(copy, local, () => crypto.randomUUID(), noDashboard)
        if (!save) return true
        // Remembered before it is sent: its answer may never come.
        account.setCopy({ ...copy, sent: save })
        const version = await send(accountId, save, copy.sent !== null)
        const now = account.reread()
        if (account.id === accountId && now.copy)
          account.setCopy(confirm(now.copy, save.saveId, version))
      } catch (error) {
        const { code } = asFailure(error)
        if (code === 'not_signed_in' || code === 'account_mismatch') return false
        if (code === 'version_conflict') {
          read = true
          lost++
          continue
        }
        throw error
      }
    }
    // Every turn lost to another device: not now.
    throw new ApiFailure('unknown', RETRY_AFTER / 1_000)
  }

  let running: Promise<void> | null = null
  let next: 'save' | 'read' | null = null

  /** Saves what has changed here; with `read`, first asks what has changed elsewhere. */
  function sync(read = false): Promise<void> {
    cancelTimer()
    // Asked for while one is running, it gets a round of its own: that one
    // may have looked at the list for the last time.
    if (read || !next) next = read ? 'read' : 'save'
    running ??= run().finally(() => {
      running = null
      syncing.value = false
    })
    return running
  }

  async function run() {
    syncing.value = true
    do {
      const read = next === 'read'
      next = null
      try {
        const mine = await locked(() => round(read))
        failure.value = null
        waitUntil = 0
        if (!mine) await account.load()
      } catch (error) {
        const why = asFailure(error)
        failure.value = why
        next = null
        const wait = (why.retryAfterSeconds ?? 0) * 1_000
        waitUntil = Date.now() + wait
        if (why.kind === 'invalid') return
        const again = () => {
          waitUntil = 0
          onReturn()
        }
        later(again, Math.max(RETRY_AFTER, wait))
        return
      }
    } while (next)
  }

  function cancelTimer() {
    clearTimeout(timer)
    timer = undefined
  }
  function later(work: () => unknown, delay: number) {
    cancelTimer()
    timer = setTimeout(() => {
      timer = undefined
      void work()
    }, delay)
  }

  function onReturn() {
    if (!account.signedIn || syncing.value || document.visibilityState === 'hidden') return
    if (Date.now() < waitUntil) return
    if (!account.account) void account.load()
    else if (failure.value || Date.now() - readAt > READ_AGAIN_AFTER) void sync(true)
  }
  const onVisibility = () => {
    // The tab may never come back: what waits for the delay goes now.
    if (document.visibilityState === 'hidden') {
      if (timer !== undefined && !failure.value) void sync()
    } else onReturn()
  }
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) onReturn()
  }

  /** Call it once the page has hydrated and the stores have read the storage. */
  function start() {
    watch(
      () => account.account?.id,
      (id) => {
        cancelTimer()
        failure.value = null
        waitUntil = 0
        told = false
        if (id !== undefined) ended.value = null
        else if (perhapsDeleted) ended.value ??= 'unknown'
        perhapsDeleted = false
        if (id === undefined) return
        void sync(true)
      },
      { immediate: true }
    )
    // Someone else's layout, left by a tab from before release 2.5.0, goes away.
    watch(
      () => account.id,
      () => {
        // Also when the same person comes back: the browser was cleared meanwhile.
        readFor.value = null
        void locked(() => {
          account.reread()
          dashboard.claim()
        })
      },
      { immediate: true }
    )
    watch([() => places.places, () => settings.current, () => dashboard.tiles], () => {
      if (!account.account) return
      const { copy, local } = account.reread()
      if (copy && isUnsaved(copy, local))
        later(() => sync(), Math.max(SAVE_DELAY, waitUntil - Date.now()))
    })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onReturn)
    window.addEventListener('pageshow', onPageShow)
  }
  onScopeDispose(() => {
    if (!import.meta.client) return
    cancelTimer()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', onReturn)
    window.removeEventListener('pageshow', onPageShow)
  })

  const refusal = (code: 'account_mismatch' | 'unsaved_changes') =>
    new ApiFailure('unknown', null, { code })

  /**
   * Asks the API to end something of the account `id`, then clears the
   * browser. Gives why it was not done: `unsaved_changes` when that would lose
   * changes the person has not agreed to lose.
   */
  async function leave(
    id: string,
    ask: () => Promise<unknown>,
    how: AccountEnd,
    losing: boolean
  ): Promise<ApiFailure | null> {
    const why = await locked(async () => {
      const { copy, local } = account.reread()
      // Another tab has signed out here meanwhile, or someone else in.
      if (account.id !== id) return account.id === null ? null : refusal('account_mismatch')
      if (!losing && copy && isUnsaved(copy, local)) return refusal('unsaved_changes')
      try {
        // The API answers with a 204: anything in it is not from there.
        if ((await ask()) !== undefined) throw new ApiFailure('unknown')
      } catch (error) {
        return asFailure(error)
      }
      account.reread()
      // Someone else has signed in meanwhile: neither their list nor their news.
      if (account.id !== null && account.id !== id) return null
      ended.value = how
      if (account.id === id) account.forget(null, { tellOfLost: !losing })
      return null
    })
    if (why && how === 'deleted' && !isRefused(why)) perhapsDeleted = true
    // It was not this account's session any more: find out whose it is.
    if (why?.code === 'not_signed_in' || why?.code === 'account_mismatch') await account.load()
    return why
  }

  /**
   * Signs out here, or on every device; the last changes are saved first.
   * When they cannot be, gives `unsaved_changes` and does nothing, unless `losing` them.
   */
  async function signOut(accountId: string, { everywhere = false, losing = false } = {}) {
    // The read finds out whether the session is still this account's.
    await sync(true)
    return everywhere
      ? leave(
          accountId,
          () => apiSend('POST', '/api/auth/sign-out-everywhere', { body: { accountId } }),
          'everywhere',
          losing
        )
      : leave(accountId, () => apiSend('POST', '/api/auth/sign-out'), 'signedOut', losing)
  }

  /** Deletes the account on the page, with all it has. */
  const deleteAccount = (accountId: string) =>
    leave(
      accountId,
      () => apiSend('DELETE', '/api/account', { query: { accountId } }),
      'deleted',
      true
    )

  return { syncing, failure, ended, hasRead, start, sync, signOut, deleteAccount }
})
