import { type NearestGaugeResponse, nearPoland } from '@weatherhub/shared'
import { computed } from 'vue'
import { READING_MAX_AGE_MS, isNearestGauge } from '~/utils/rivers'
import type { Coordinates } from './useForecast'
import { usePointData } from './usePointData'

/** As long as its measurement is one the API would still give. */
const holdsUntil = ({ gauge, fetchedAt }: NearestGaugeResponse) =>
  Date.parse(gauge?.reading?.measuredAt ?? fetchedAt) + READING_MAX_AGE_MS

/**
 * The IMGW river gauge nearest to a point; `ready` without a gauge means
 * there is none within 20 km, `off` that the point is far from Poland.
 */
export function useNearestGauge(point: () => Coordinates | null) {
  const { data, status, stale, failure, retry } = usePointData(point, {
    path: '/api/rivers/nearest',
    isAnswer: isNearestGauge,
    holdsUntil,
    isStale: (answer) => answer.stale,
    covers: nearPoland
  })
  return {
    gauge: computed(() => data.value?.gauge ?? null),
    status,
    stale,
    failure,
    retry
  }
}
