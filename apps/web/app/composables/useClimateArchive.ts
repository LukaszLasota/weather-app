import { computed } from 'vue'
import { isClimateArchive } from '~/utils/climate-archive'
import { DATA_REFRESH_MS, useApiData } from './useApiData'

/**
 * The climate archive of a city of the map, by its GeoNames id. Asks once
 * the component is mounted and when the id changes; it grows once a night,
 * so an open page does not ask again, unless it is to `refresh`. Null asks
 * for nothing.
 */
export function useClimateArchive(id: () => number | null, { refresh = false } = {}) {
  const { data, status, failure, retry } = useApiData(() => (id() === null ? null : {}), {
    path: () => `/api/climate/archive/${id()}`,
    isAnswer: isClimateArchive,
    holdsUntil: () => Infinity,
    every: refresh ? 6 * DATA_REFRESH_MS : Infinity
  })
  return {
    archive: data,
    /** Without an id it is still to come. */
    status: computed(() => (status.value === 'off' ? 'loading' : status.value)),
    failure,
    retry
  }
}
