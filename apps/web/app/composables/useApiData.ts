import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'

/** `off`: nothing to ask for. */
export type DataStatus = 'off' | 'loading' | 'ready' | 'error'

/** How often a page left open asks again. */
export const DATA_REFRESH_MS = 10 * 60_000
/** How soon after a failure or an old answer: the API leaves a source alone for a minute. */
export const DATA_RETRY_MS = 61_000
/** Such retries in a row; more would not help while the source is down. */
export const DATA_RETRIES = 3
/** How often it sees whether it is time. By the clock, so it holds after a sleep too. */
export const DATA_TICK_MS = 30_000

export interface DataSource<T> {
  path: string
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
}

/**
 * What one address of the API says, kept current: asked for after the
 * component is mounted, when the query changes and every ten minutes, but
 * not while the page is hidden or the data are not shown. An answer to a
 * query left meanwhile is dropped. A null query asks for nothing.
 */
export function useApiData<T>(
  query: () => Record<string, number> | null,
  {
    path,
    isAnswer,
    holdsUntil,
    isStale = () => false,
    prune = (answer) => answer,
    shown = () => true
  }: DataSource<T>
) {
  const data = shallowRef<T | null>(null)
  const status = ref<DataStatus>('off')
  /** Why there are no data, with the status `error`. */
  const failure = shallowRef<ApiFailure | null>(null)
  /** The last look failed: what is shown is from one before. */
  const failed = ref(false)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  /** When to ask again; null while asking or with nothing to ask for. */
  let askAt: number | null = null
  /** Looks in a row that gave nothing current. */
  let misses = 0

  const holds = () => data.value !== null && holdsUntil(data.value) > Date.now()

  /** For a new query, or when what is shown says nothing of now. */
  function startOver() {
    controller?.abort()
    data.value = null
    failure.value = null
    failed.value = false
    misses = 0
    status.value = query() ? 'loading' : 'off'
    // Overdue: the first look when it is shown asks.
    askAt = query() ? 0 : null
    if (shown()) void ask()
  }

  async function ask() {
    const params = query()
    controller?.abort()
    askAt = null
    if (!params) return
    const current = new AbortController()
    controller = current
    try {
      const body = await apiGet<unknown>(path, params, current.signal)
      if (current.signal.aborted) return
      if (!isAnswer(body)) throw new ApiFailure('unknown')
      data.value = body
      status.value = 'ready'
      failure.value = null
      failed.value = false
      // By a clock ahead of the server's, an answer can be past its time already.
      misses = isStale(body) || !holds() ? misses + 1 : 0
    } catch (error) {
      if (current.signal.aborted) return
      failed.value = true
      misses++
      if (!holds()) {
        data.value = null
        failure.value =
          error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
        status.value = 'error'
      } else if (data.value) data.value = prune(data.value, Date.now())
    }
    const soon = misses > 0 && misses <= DATA_RETRIES
    const next = Date.now() + (soon ? DATA_RETRY_MS : DATA_REFRESH_MS)
    // Sooner when what is shown stops holding before that.
    const until = data.value === null ? next : holdsUntil(data.value)
    askAt = until > Date.now() ? Math.min(next, until) : next
  }

  /** Asks when it is time and someone sees the data. */
  function look() {
    if (document.hidden || askAt === null || !shown()) return
    const wait = askAt - Date.now()
    // Long overdue, as after a sleep or a while not shown, and too old by now.
    if (wait < -DATA_REFRESH_MS && !holds()) startOver()
    // Longer than ever planned: the clock was set back meanwhile.
    else if (wait <= 0 || wait > DATA_REFRESH_MS) void ask()
  }

  onMounted(() => {
    startOver()
    timer = setInterval(look, DATA_TICK_MS)
    document.addEventListener('visibilitychange', look)
    watch(() => JSON.stringify(query()), startOver)
    watch(shown, look)
  })
  onScopeDispose(() => {
    controller?.abort()
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', look)
  })

  /** There may be something newer that could not be had. */
  const stale = computed(() => data.value !== null && (failed.value || isStale(data.value)))
  return { data, status, stale, failed, failure, retry: startOver }
}
