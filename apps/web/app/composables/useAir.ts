import type { AirResponse } from '@weatherhub/shared'
import { isAir } from '~/utils/air'
import type { Coordinates } from './useForecast'
import { usePointData } from './usePointData'

/** An hour of the model, or a measurement, says little of the air this long after it. */
const AIR_HOLDS_MS = 3 * 3_600_000
const holdsUntil = ({ model, station }: AirResponse) =>
  Date.parse(model?.time ?? station?.reading?.measuredAt ?? '1970-01-01') + AIR_HOLDS_MS

/** The air quality at a point: the model anywhere, and the nearest station in Poland. */
export function useAir(point: () => Coordinates | null) {
  const {
    data: air,
    status,
    stale
  } = usePointData(point, {
    path: '/api/air',
    isAnswer: isAir,
    holdsUntil
  })
  return { air, status, stale }
}
