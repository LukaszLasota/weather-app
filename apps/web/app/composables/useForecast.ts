import type { ForecastResponse } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'

export type ForecastStatus = 'loading' | 'ready' | 'error'

export interface Coordinates {
  latitude: number
  longitude: number
}

/** How long a forecast is reused in this page before it is asked for again. */
const REUSE_MS = 5 * 60_000

// The start page shows a place in the "Now" card and in its own card: one
// request serves both. Failures are not kept, so a retry asks again.
const shared = new Map<string, { at: number; answer: Promise<ForecastResponse> }>()

const isForecast = (body: unknown): body is ForecastResponse => {
  const b = body as Partial<ForecastResponse> | null
  return (
    typeof b === 'object' &&
    b !== null &&
    typeof b.current === 'object' &&
    b.current !== null &&
    Array.isArray(b.daily) &&
    typeof b.location?.utcOffsetSeconds === 'number' &&
    Math.abs(b.location.utcOffsetSeconds) <= 86_400
  )
}

function request({ latitude, longitude }: Coordinates): Promise<ForecastResponse> {
  const key = `${latitude},${longitude}`
  const hit = shared.get(key)
  if (hit && Date.now() - hit.at < REUSE_MS) return hit.answer
  const answer = apiGet<unknown>('/api/forecast', { lat: latitude, lon: longitude }).then(
    (body) => {
      if (!isForecast(body)) throw new ApiFailure('unknown')
      return body
    }
  )
  shared.set(key, { at: Date.now(), answer })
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
 * The forecast for a point, for cards on the start page. Asks after the
 * component is mounted (the page is prerendered without data) and again when
 * the point changes; an answer for an old point is dropped.
 */
export function useForecast(point: () => Coordinates | null) {
  const forecast = shallowRef<ForecastResponse | null>(null)
  const status = ref<ForecastStatus>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  let run = 0
  let active = true

  async function load() {
    const target = point()
    const mine = ++run
    forecast.value = null
    failure.value = null
    status.value = 'loading'
    if (!target) return
    try {
      const body = await request(target)
      if (!active || mine !== run) return
      forecast.value = body
      status.value = 'ready'
    } catch (error) {
      if (!active || mine !== run) return
      failure.value =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
      status.value = 'error'
    }
  }

  onMounted(() => {
    void load()
    watch(
      () => {
        const target = point()
        return target ? `${target.latitude},${target.longitude}` : ''
      },
      () => void load()
    )
  })
  onScopeDispose(() => (active = false))

  return { forecast, status, failure, retry: load }
}
