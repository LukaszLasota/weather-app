import type { WarningsResponse } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { apiGet } from '~/utils/api'
import { clockSkew, isWarnings } from '~/utils/warnings'

/** How old a list gets before a page left open looks again: as old as the API lets it. */
export const WARNINGS_REFRESH_MS = 10 * 60_000
/** Asked a moment later, so that the API has surely let go of the old list. */
const REFRESH_MARGIN_MS = 2_000
/** How soon to look again without a current list: the API leaves IMGW alone for a minute. */
export const WARNINGS_RETRY_MS = 61_000
/** Such looks in a row; more would not help while the source is down. */
export const EARLY_WARNINGS_RETRIES = 3
/**
 * How often an open page sees what is due: a warning that ended, a list that
 * got old. By the clock, not one long timer, so it holds after a sleep too.
 */
export const WARNINGS_TICK_MS = 30_000

export type WarningsStatus = 'loading' | 'ready' | 'error'

/** What is known about some warnings of one kind. */
export interface KnownWarnings<Warning> {
  /** After an `error` the warnings are the last known ones: none does not mean there are none. */
  status: WarningsStatus
  warnings: Warning[]
  /** When the list was fetched, if IMGW has not answered since it got old. */
  staleSince: string | null
  /** False when some of IMGW's list could not be read: a warning may be missing. */
  complete: boolean
  /** The time they were picked for (ms). */
  now: number
}

/**
 * IMGW's warnings for the country, while `wanted`. Asks after the component
 * is mounted and when a list is ten minutes old; sooner after an old list or
 * a failure. A hidden page does not look again until it is seen. Each look
 * also calls `alongside`, for what must be learnt with the warnings.
 */
export function useWarnings(
  wanted: () => boolean,
  alongside: (signal: AbortSignal) => Promise<void> = async () => {}
) {
  /** The last lists, each kept when a later look fails. */
  const meteo = shallowRef<WarningsResponse['meteo']>(null)
  const hydro = shallowRef<WarningsResponse['hydro']>(null)
  const status = ref<Record<'meteo' | 'hydro', WarningsStatus>>({
    meteo: 'loading',
    hydro: 'loading'
  })
  /** The last call of `alongside` failed. */
  const missed = ref(false)
  /** Looking again long after it was due, as on a computer that slept. */
  const overdue = ref(false)
  /** The time to pick the warnings by (ms), right also when this computer's clock is not. */
  const now = ref(0)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let skew = 0
  let asking = false
  /** When to look again, by this computer's clock; null before the first answer. */
  let lookAt: number | null = null
  let earlyRetries = 0

  /** Plans the next look: soon, a few times, unless all is there; else when a `current` list gets old. */
  function lookAgain(all: boolean, current: { fetchedAt: string }[]) {
    const soon = !all && earlyRetries < EARLY_WARNINGS_RETRIES
    earlyRetries = soon ? earlyRetries + 1 : 0
    const ages = current.map((list) => Date.now() + skew - Date.parse(list.fetchedAt))
    const age = Math.max(0, ...ages)
    const rest = Math.max(WARNINGS_REFRESH_MS - age, 0) + REFRESH_MARGIN_MS
    lookAt = Date.now() + (soon || rest < WARNINGS_RETRY_MS ? WARNINGS_RETRY_MS : rest)
  }

  async function ask() {
    controller?.abort()
    asking = false
    if (!wanted()) return
    asking = true
    const current = new AbortController()
    controller = current
    // Each on its own: what `alongside` lacks takes nothing from the lists.
    const [listed, learnt] = await Promise.allSettled([
      apiGet<unknown>('/api/warnings', {}, current.signal),
      alongside(current.signal)
    ])
    if (current.signal.aborted) return
    const body = listed.status === 'fulfilled' && isWarnings(listed.value) ? listed.value : null
    // In place of a list that is missing the last one stays, marked as not checked.
    meteo.value = body?.meteo ?? meteo.value
    hydro.value = body?.hydro ?? hydro.value
    status.value = {
      meteo: body?.meteo ? 'ready' : 'error',
      hydro: body?.hydro ? 'ready' : 'error'
    }
    const lists = body ? [body.meteo, body.hydro].filter((list) => list !== null) : []
    const fresh = lists.filter((list) => !list.stale)
    const telling = fresh[0] ?? lists[0]
    if (telling) {
      const found = clockSkew(telling, Date.now())
      // An old list cannot show that the clock is right: what a current one showed holds.
      if (found !== 0 || !telling.stale) skew = found
    }
    missed.value = learnt.status === 'rejected'
    overdue.value = false
    asking = false
    now.value = Date.now() + skew
    lookAgain(fresh.length === 2 && !missed.value, fresh)
  }

  /** Asks when it is time; otherwise only moves the time. */
  function look() {
    // `now` waits for an answer on its way: by an old list alone, there
    // could seem to be no warnings.
    if (document.hidden || asking || !wanted()) return
    const wait = lookAt === null ? 0 : lookAt - Date.now()
    // Longer than ever planned: the clock was set back meanwhile.
    if (wait <= 0 || wait > WARNINGS_REFRESH_MS + REFRESH_MARGIN_MS) {
      overdue.value = wait < -WARNINGS_REFRESH_MS
      void ask()
    } else now.value = Date.now() + skew
  }

  /** Asks at once, as for something new. */
  function restart() {
    earlyRetries = 0
    status.value = {
      meteo: meteo.value ? status.value.meteo : 'loading',
      hydro: hydro.value ? status.value.hydro : 'loading'
    }
    missed.value = false
    void ask()
  }

  /** What is known about `warnings`, picked from the list of their kind. */
  function known<W>(kind: 'meteo' | 'hydro', warnings: W[]): KnownWarnings<W> {
    const list = kind === 'meteo' ? meteo.value : hydro.value
    const listed = status.value[kind]
    // An empty list from before a long sleep does not mean there are none now.
    const unsure = overdue.value && listed === 'ready' && warnings.length === 0
    return {
      status: unsure ? 'loading' : listed,
      warnings,
      staleSince: list?.stale ? list.fetchedAt : null,
      complete: list?.complete !== false,
      now: now.value
    }
  }

  onMounted(() => {
    void ask()
    timer = setInterval(look, WARNINGS_TICK_MS)
    document.addEventListener('visibilitychange', look)
  })
  onScopeDispose(() => {
    controller?.abort()
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', look)
  })

  return { meteo, hydro, status, missed, now, known, look, restart }
}
