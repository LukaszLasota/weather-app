import type { AccountData } from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useAccountStore } from '~/stores/account'
import { readPlaces, usePlacesStore } from '~/stores/places'
import { isSettings, useSettingsStore } from '~/stores/settings'
import { confirm, isUnsaved, nextSave, receive } from '~/utils/account-sync'
import { ApiFailure, apiGet, apiSend, asFailure } from '~/utils/api'
import { locked } from '~/utils/locked'

/** A few clicks in a row become one save. */
const SAVE_DELAY = 1_000
/** Coming back to the tab asks for the other devices' changes, but not every time. */
const READ_AGAIN_AFTER = 30_000
const RETRY_AFTER = 60_000
/** Two devices saving at once: each lost turn costs a read and a save. */
const MAX_TURNS = 5

function readData(value: unknown): AccountData | null {
  const v = value as Partial<Record<keyof AccountData, unknown>> | null | undefined
  if (typeof v?.accountId !== 'string' || typeof v.version !== 'number') return null
  if (!Array.isArray(v.saves) || !Array.isArray(v.places)) return null
  return {
    accountId: v.accountId,
    version: v.version,
    places: readPlaces(v.places),
    settings: isSettings(v.settings) ? v.settings : null,
    saves: v.saves.filter((save) => typeof save === 'string')
  }
}

/** How the account last went away in this tab; `unknown`: perhaps deleted. */
export type AccountEnd = 'signedOut' | 'everywhere' | 'deleted' | 'unknown'

/**
 * Keeps the places and settings of this browser the same as the account's:
 * reads at the start and on coming back to the tab, saves after each change.
 * Without a network the changes wait in the browser. The rules are in
 * utils/account-sync.ts.
 */
export const useAccountSyncStore = defineStore('account-sync', () => {
  const account = useAccountStore()
  const places = usePlacesStore()
  const settings = useSettingsStore()

  const syncing = ref(false)
  /** Why the last try did not work; the changes are still in the browser. */
  const failure = shallowRef<ApiFailure | null>(null)
  const ended = ref<AccountEnd | null>(null)
  let readAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function join(remote: AccountData) {
    const { copy, local } = account.reread()
    if (!copy) return
    const first = copy.shared.version === 0
    const joined = receive(copy, local, remote)
    // The list first: cut short, the join is simply done again.
    places.replace(joined.local.places)
    settings.current = joined.local.settings
    account.setCopy(joined.copy)
    const { added, dropped } = joined
    if ((first && added > 0) || dropped.length > 0)
      account.notice = { kind: 'joined', added: first ? added : 0, dropped }
  }

  /** One read and one save, as needed. False: someone else is signed in, or no one. */
  async function round(read: boolean): Promise<boolean> {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      account.reread()
      const accountId = account.id
      if (accountId === null) return true
      try {
        if (read) {
          const remote = readData(await apiGet<unknown>('/api/account/data', {}))
          if (!remote) throw new ApiFailure('unknown')
          if (remote.accountId !== accountId) return false
          if (account.id !== accountId) return true
          join(remote)
          readAt = Date.now()
          read = false
        }
        const { copy, local } = account.reread()
        const save = copy && nextSave(copy, local, () => crypto.randomUUID())
        if (!save) return true
        // Remembered before it is sent: its answer may never come.
        account.setCopy({ ...copy, sent: save })
        const body = { accountId, ...save }
        const { version } = await apiSend<{ version: number }>('PUT', '/api/account/data', { body })
        const now = account.reread()
        if (account.id === accountId && now.copy)
          account.setCopy(confirm(now.copy, save.saveId, version))
      } catch (error) {
        const { code, kind } = asFailure(error)
        if (code === 'not_signed_in' || code === 'account_mismatch') return false
        if (code === 'version_conflict') {
          read = true
          continue
        }
        if (kind === 'invalid') {
          // The API will never take this one, so it must not block the next.
          const { copy } = account.reread()
          if (copy) account.setCopy({ ...copy, sent: null })
        }
        throw error
      }
    }
    return true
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
        if (!mine) await account.load()
      } catch (error) {
        const why = asFailure(error)
        failure.value = why
        next = null
        if (why.kind !== 'invalid')
          later(onReturn, Math.max(RETRY_AFTER, (why.retryAfterSeconds ?? 0) * 1_000))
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
        if (id === undefined) return
        ended.value = null
        void sync(true)
      },
      { immediate: true }
    )
    watch([() => places.places, () => settings.current], () => {
      if (!account.account) return
      const { copy, local } = account.reread()
      if (copy && isUnsaved(copy, local)) later(() => sync(), SAVE_DELAY)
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

  /** Asks the API to end something, then clears the browser. Gives why it did not work. */
  async function leave(ask: () => Promise<void>, how: AccountEnd): Promise<ApiFailure | null> {
    const why = await locked(async () => {
      try {
        await ask()
      } catch (error) {
        return asFailure(error)
      }
      ended.value = how
      account.forget(null, { tellOfLost: how !== 'deleted' })
      return null
    })
    if (why?.code === 'not_signed_in' || why?.code === 'account_mismatch') {
      // It was not this account's session any more: find out whose it is.
      await account.load()
      if (how === 'deleted' && !account.signedIn) ended.value = 'unknown'
    }
    return why
  }

  /** Signs out here, or on every device; the last changes are saved first. */
  async function signOut(everywhere = false): Promise<ApiFailure | null> {
    if (account.account) await sync()
    const path = everywhere ? '/api/auth/sign-out-everywhere' : '/api/auth/sign-out'
    return leave(() => apiSend('POST', path), everywhere ? 'everywhere' : 'signedOut')
  }

  /** Deletes the account on the page, with all it has. */
  const deleteAccount = (accountId: string): Promise<ApiFailure | null> =>
    leave(() => apiSend('DELETE', '/api/account', { query: { accountId } }), 'deleted')

  return { syncing, failure, ended, start, sync, signOut, deleteAccount }
})
