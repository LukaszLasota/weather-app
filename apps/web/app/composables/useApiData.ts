import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet, asFailure } from '~/utils/api'
import { useAskAgain } from './useOnline'
import { TICK_MS, useTicks } from './useTicks'

/** `off`: nothing to ask for. */
export type DataStatus = 'off' | 'loading' | 'ready' | 'error'

/** How often a page left open asks again. */
export const DATA_REFRESH_MS = 10 * 60_000
/** How soon after a failure or an old answer: the API leaves a source alone for a minute. */
export const DATA_RETRY_MS = 61_000
/** Such retries in a row; more would not help while the source is down. */
export const DATA_RETRIES = 3
/** How often it sees whether it is time. */
export const DATA_TICK_MS = TICK_MS

export interface DataSource<T> {
  /** The address; a function when it depends on what the page shows. */
  path: string | (() => string)
  /** Whether an answer has the shape the page reads. */
  isAnswer: (body: unknown) => body is T
  /** Until when (ms) an answer may be shown while newer ones cannot be had. */
  holdsUntil: (answer: T) => number
  /** Whether an answer itself says that its source gives nothing newer. */
  isStale?: (answer: T) => boolean
  /** What of an answer still holds (at `now`, ms) when a newer one could not be had; by default all. */
  prune?: (answer: T, now: number) => T
  /** Whether anything shows the data now; by default always. Without it nothing is asked for. */
  shown?: () => boolean
  /** How often to ask again (ms); `Infinity`: never by itself, but for what was only a copy. */
  every?: number
  /** How to ask; by default each asks for itself. */
  get?: (path: string, query: Record<string, number>, signal: AbortSignal) => Promise<unknown>
}

/**
 * What one address of the API says, kept current: asked for after the
 * component is mounted, when the query changes and every ten minutes, but
 * not while the page is hidden or the data are not shown, nor sooner than a
 * refusal says (Retry-After). An answer to a query left meanwhile is
 * dropped. A null query asks for nothing.
 */
export function useApiData<T>(
  query: () => Record<string, number> | null,
  {
    path,
    isAnswer,
    holdsUntil,
    isStale = () => false,
    prune = (answer) => answer,
    shown = () => true,
    every = DATA_REFRESH_MS,
    get = apiGet
  }: DataSource<T>
) {
  const data = shallowRef<T | null>(null)
  const status = ref<DataStatus>('off')
  /** Why there are no data, with the status `error`. */
  const failure = shallowRef<ApiFailure | null>(null)
  /** Why the last look failed: what is shown is from one before. */
  const missed = shallowRef<ApiFailure | null>(null)
  let controller: AbortController | undefined
  let asking = false
  /** When to ask again; null while asking or with nothing to ask for. */
  let askAt: number | null = null
  /** How long to wait for that. */
  let planned = 0
  /** Looks in a row that gave nothing current. */
  let misses = 0

  const address = () => (typeof path === 'string' ? path : path())
  const holds = () => data.value !== null && holdsUntil(data.value) > Date.now()

  /** For a new query, or when what is shown says nothing of now. */
  function startOver(): Promise<void> {
    controller?.abort()
    data.value = null
    failure.value = null
    missed.value = null
    misses = 0
    status.value = query() ? 'loading' : 'off'
    // Overdue: the first look when it is shown asks.
    askAt = query() ? 0 : null
    return shown() ? ask() : Promise.resolve()
  }

  function giveUp() {
    data.value = null
    failure.value = missed.value
    status.value = 'error'
  }

  async function ask() {
    const params = query()
    controller?.abort()
    askAt = null
    if (!params) return
    const current = new AbortController()
    controller = current
    asking = true
    try {
      const body = await get(address(), params, current.signal)
      if (current.signal.aborted) return
      if (!isAnswer(body)) throw new ApiFailure('unknown')
      data.value = body
      status.value = 'ready'
      failure.value = null
      missed.value = null
      again.reset()
      // By a clock ahead of the server's, an answer can be past its time already.
      misses = isStale(body) || !holds() ? misses + 1 : 0
    } catch (error) {
      if (current.signal.aborted) return
      const why = asFailure(error)
      missed.value = why
      misses++
      // Without a connection: what the browser kept is better than nothing.
      if (data.value === null && why.kept !== null && isAnswer(why.kept)) data.value = why.kept
      if (data.value === null || !holds()) giveUp()
      else {
        data.value = prune(data.value, Date.now())
        status.value = 'ready'
        if (every === Infinity && why.kept !== null) again.soon()
      }
    } finally {
      if (controller === current) asking = false
    }
    if (every === Infinity) return
    const soon = misses > 0 && misses <= DATA_RETRIES
    const next = soon ? Math.min(DATA_RETRY_MS, every) : every
    // Sooner when what is shown stops holding before that.
    const rest = data.value === null ? next : holdsUntil(data.value) - Date.now()
    const refused = (missed.value?.retryAfterSeconds ?? 0) * 1_000
    planned = Math.max(rest > 0 ? Math.min(next, rest) : next, refused)
    askAt = Date.now() + planned
  }

  /** Asks when it is time and someone sees the data. */
  function look() {
    if (document.hidden || !shown()) return
    /** What is shown is from a look before the last, and stopped holding. */
    const expired = missed.value !== null && data.value !== null && !holds()
    if (askAt === null) {
      // Asked for once: nothing newer is on its way.
      if (expired && !asking) giveUp()
      return
    }
    const wait = askAt - Date.now()
    // Long overdue, as after a sleep or a while not shown, and too old by now.
    if (wait < -DATA_REFRESH_MS && !holds()) void startOver()
    // Longer than planned: the clock was set back meanwhile.
    else if (wait <= 0 || wait > planned) void ask()
    // It stopped holding before the API lets anyone ask again.
    else if (expired) giveUp()
  }

  useTicks(look)
  const again = useAskAgain(() => {
    if (asking || missed.value?.kind !== 'network') return
    askAt = 0
    look()
  })
  onMounted(() => {
    void startOver()
    watch(
      () => JSON.stringify([address(), query()]),
      () => {
        again.reset()
        void startOver()
      }
    )
    watch(shown, look)
  })
  onScopeDispose(() => controller?.abort())

  /** The last look failed: what is shown is from one before. */
  const failed = computed(() => missed.value !== null)
  /** There may be something newer that could not be had. */
  const stale = computed(() => data.value !== null && (failed.value || isStale(data.value)))
  return { data, status, stale, failed, failure, retry: startOver }
}
