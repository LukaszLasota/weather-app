import type { ForecastResponse } from '@weatherhub/shared'
import { computed } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { DATA_REFRESH_MS } from './useApiData'
import { forecastHolds, isForecast } from './usePlaceForecast'
import { usePointData } from './usePointData'

export interface Coordinates {
  latitude: number
  longitude: number
}

/** How long a forecast is reused in this page before it is asked for again. */
const REUSE_MS = 5 * 60_000
/** The same for an old one: a newer may come any minute. */
const REUSE_STALE_MS = 30_000

// A page can show a place in a few cards: one request serves them all.
// Failures are not kept, so a retry asks again.
const shared = new Map<string, { until: number; answer: Promise<unknown> }>()
const keyOf = (lat?: number, lon?: number) => `${lat},${lon}`

function request(path: string, query: Record<string, number>): Promise<unknown> {
  const key = keyOf(query.lat, query.lon)
  const hit = shared.get(key)
  const left = hit ? hit.until - Date.now() : 0
  // More than it can be: the clock was set back meanwhile.
  if (hit && left > 0 && left <= REUSE_MS) return hit.answer
  const answer = apiGet<unknown>(path, query).then((body) => {
    if (!isForecast(body)) throw new ApiFailure('unknown')
    const mine = shared.get(key)
    if (body.meta.stale && mine) mine.until = Date.now() + REUSE_STALE_MS
    return body
  })
  shared.set(key, { until: Date.now() + REUSE_MS, answer })
  answer.catch(() => {
    if (shared.get(key)?.answer === answer) shared.delete(key)
  })
  return answer
}

/** Forgets every forecast kept for reuse (tests). */
export function clearSharedForecasts() {
  shared.clear()
}

/**
 * The forecast for a point, for a card. Asks after the component is mounted
 * (the page is prerendered without data) and again when the point changes;
 * with `refresh` also every ten minutes, and by itself after a failure.
 */
export function useForecast(point: () => Coordinates | null, { refresh = false } = {}) {
  const { data, status, stale, failure, retry } = usePointData<ForecastResponse>(point, {
    path: '/api/forecast',
    isAnswer: isForecast,
    holdsUntil: forecastHolds,
    isStale: ({ meta }) => meta.stale,
    every: refresh ? DATA_REFRESH_MS : Infinity,
    get: request
  })
  return {
    forecast: data,
    /** Without a point it is still to come. */
    status: computed(() => (status.value === 'off' ? 'loading' : status.value)),
    /** There may be a newer one that could not be had. */
    stale,
    failure,
    retry: () => {
      const at = point()
      // Whoever has an answer and asks again wants a newer one, not the same.
      if (at && data.value) shared.delete(keyOf(at.latitude, at.longitude))
      return retry()
    }
  }
}
