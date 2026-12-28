import type { AirResponse } from '@weatherhub/shared'
import { computed } from 'vue'
import { INDEX_MAX_AGE_MS, isAir } from '~/utils/air'
import type { Coordinates } from './useForecast'
import { usePointData } from './usePointData'

/** An hour of the model says little of the air this long after it. */
const MODEL_HOLDS_MS = 3 * 3_600_000
/** As long as both parts hold. */
const holdsUntil = ({ model, station }: AirResponse) =>
  Math.min(
    model ? Date.parse(model.time) + MODEL_HOLDS_MS : Infinity,
    station?.reading ? Date.parse(station.reading.measuredAt) + INDEX_MAX_AGE_MS : Infinity
  )

/** The air quality at a point: the model anywhere, and the nearest station in Poland. */
export function useAir(point: () => Coordinates | null) {
  const {
    data: air,
    status,
    failed,
    failure,
    retry
  } = usePointData(point, {
    path: '/api/air',
    isAnswer: isAir,
    holdsUntil,
    // The API could not have the model just now: worth asking again soon.
    isStale: ({ model }) => model === null
  })
  return {
    air,
    status,
    // Only a missing model is no news: the card says so itself.
    stale: computed(() => air.value !== null && failed.value),
    failure,
    retry
  }
}
