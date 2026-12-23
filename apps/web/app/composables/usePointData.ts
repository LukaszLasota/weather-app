import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import type { Coordinates } from './useForecast'

/** `off`: no place yet, or one the source knows nothing of, so there is nothing to ask for. */
export type PointStatus = 'off' | 'loading' | 'ready' | 'error'

/** How often a page left open asks again. */
export const POINT_REFRESH_MS = 10 * 60_000
/** How soon after a failure or an old answer: the API leaves a source alone for a minute. */
export const POINT_RETRY_MS = 61_000
/** Such retries in a row; more would not help while the source is down. */
export const POINT_RETRIES = 3
/** How often it sees whether it is time. By the clock, so it holds after a sleep too. */
export const POINT_TICK_MS = 30_000

interface Source<T> {
  /** Asked with `lat` and `lon`. */
  path: string
  /** Whether an answer has the shape the page reads. */
  isAnswer: (body: unknown) => body is T
  /** Until when (ms) an answer may be shown while newer ones cannot be had. */
  holdsUntil: (answer: T) => number
  /** Whether an answer itself says that its source gives nothing newer. */
  isStale?: (answer: T) => boolean
  /** Whether to ask about a point at all; by default always. */
  covers?: (latitude: number, longitude: number) => boolean
}

/**
 * What one address of the API says about a point. Asks after the component
 * is mounted, when the point changes and every ten minutes, but a hidden
 * page does not ask again until it is seen. An answer for a point left
 * meanwhile is dropped.
 */
export function usePointData<T>(
  point: () => Coordinates | null,
  { path, isAnswer, holdsUntil, isStale = () => false, covers = () => true }: Source<T>
) {
  const data = shallowRef<T | null>(null)
  const status = ref<PointStatus>('off')
  /** The last look failed: what is shown is from one before. */
  const failed = ref(false)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  /** When to ask again; null while asking or with nothing to ask for. */
  let askAt: number | null = null
  /** Looks in a row that gave nothing current. */
  let misses = 0

  const holds = () => data.value !== null && holdsUntil(data.value) > Date.now()

  /** For a new point, or when what is shown says nothing of now. */
  function startOver() {
    data.value = null
    failed.value = false
    misses = 0
    const target = point()
    const covered = target && covers(target.latitude, target.longitude)
    status.value = covered ? 'loading' : 'off'
    void ask(covered ? target : null)
  }

  async function ask(target: Coordinates | null) {
    controller?.abort()
    askAt = null
    if (!target) return
    const current = new AbortController()
    controller = current
    try {
      const { latitude: lat, longitude: lon } = target
      const body = await apiGet<unknown>(path, { lat, lon }, current.signal)
      if (current.signal.aborted) return
      if (!isAnswer(body)) throw new ApiFailure('unknown')
      data.value = body
      status.value = 'ready'
      failed.value = false
      // By a clock ahead of the server's, an answer can be past its time already.
      misses = isStale(body) || !holds() ? misses + 1 : 0
    } catch {
      if (current.signal.aborted) return
      failed.value = true
      misses++
      if (!holds()) {
        data.value = null
        status.value = 'error'
      }
    }
    const soon = misses > 0 && misses <= POINT_RETRIES
    const next = Date.now() + (soon ? POINT_RETRY_MS : POINT_REFRESH_MS)
    // Sooner when what is shown stops holding before that.
    const until = data.value === null ? next : holdsUntil(data.value)
    askAt = until > Date.now() ? Math.min(next, until) : next
  }

  function tick() {
    if (document.hidden || askAt === null) return
    const wait = askAt - Date.now()
    // Long overdue, as on a computer that slept, and too old by now.
    if (wait < -POINT_REFRESH_MS && !holds()) startOver()
    // Longer than ever planned: the clock was set back meanwhile.
    else if (wait <= 0 || wait > POINT_REFRESH_MS) void ask(point())
  }

  onMounted(() => {
    startOver()
    timer = setInterval(tick, POINT_TICK_MS)
    document.addEventListener('visibilitychange', tick)
    watch(() => {
      const target = point()
      return target ? `${target.latitude},${target.longitude}` : ''
    }, startOver)
  })
  onScopeDispose(() => {
    controller?.abort()
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', tick)
  })

  /** There may be something newer that could not be had. */
  const stale = computed(() => data.value !== null && (failed.value || isStale(data.value)))
  return { data, status, stale, failed }
}
