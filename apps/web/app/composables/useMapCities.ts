import type { Language, MapCitiesResponse } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { isMapCities } from '~/utils/map'

const HOUR_MS = 3_600_000
/** How soon to look again after stale data: the API is fetching new data meanwhile. */
export const STALE_RETRY_MS = 5_000
/** The same with cities missing: the API lets such an answer be cached for a minute. */
export const MISSING_RETRY_MS = 61_000
/** Such looks in a row; more would not help while the source is down. */
export const EARLY_RETRIES = 3

/**
 * The map cities' hours. Asks after the component is mounted, again soon when
 * the answer was stale (with few visitors the first one gets old data) or
 * without some of the cities, and after every full hour, so "now" stays true on a page left open. A failed
 * later look keeps the data on screen.
 */
export function useMapCities(language: () => Language) {
  const data = shallowRef<MapCitiesResponse | null>(null)
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  /** When the page last looked: the hour the slider starts at. */
  const now = ref(0)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let earlyRetries = 0

  function stop() {
    controller?.abort()
    clearTimeout(timer)
  }

  function lookAgain({ cities, meta }: MapCitiesResponse) {
    const missing = cities.some((city) => city.forecast === null)
    const early = (missing || meta.stale) && earlyRetries < EARLY_RETRIES
    earlyRetries = early ? earlyRetries + 1 : 0
    // A second past the hour, so the clock has surely moved on.
    const nextHour = HOUR_MS - (Date.now() % HOUR_MS) + 1000
    const delay = missing ? MISSING_RETRY_MS : STALE_RETRY_MS
    timer = setTimeout(() => void ask(), early ? Math.min(delay, nextHour) : nextHour)
  }

  async function ask() {
    stop()
    const current = new AbortController()
    controller = current
    if (!data.value) {
      failure.value = null
      status.value = 'loading'
    }
    try {
      const body = await apiGet<unknown>('/api/map/cities', { lang: language() }, current.signal)
      if (current.signal.aborted) return
      if (!isMapCities(body)) throw new ApiFailure('unknown')
      data.value = body
      status.value = 'ready'
    } catch (error) {
      if (current.signal.aborted) return
      if (!data.value) {
        failure.value =
          error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
        status.value = 'error'
        return
      }
    }
    now.value = Date.now()
    lookAgain(data.value)
  }

  onMounted(() => void ask())
  onScopeDispose(stop)

  return { data, status, failure, now, retry: () => void ask() }
}
