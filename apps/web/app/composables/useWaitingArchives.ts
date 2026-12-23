import type { ClimateArchiveList } from '@weatherhub/shared'
import { onMounted, onScopeDispose, shallowRef } from 'vue'
import { apiGet } from '~/utils/api'

const isList = (body: unknown): body is ClimateArchiveList =>
  Array.isArray((body as ClimateArchiveList | null)?.cities) &&
  (body as ClimateArchiveList).cities.every(
    (city) => Number.isInteger(city?.id) && typeof city.ready === 'boolean'
  )

/**
 * The cities whose climate archive is still being downloaded, to mark them
 * in a list. It only helps to choose: when it cannot be had, none is marked
 * and the city's own answer says the same.
 */
export function useWaitingArchives() {
  const waiting = shallowRef<ReadonlySet<number>>(new Set())
  const controller = new AbortController()
  onMounted(async () => {
    try {
      const body = await apiGet<unknown>('/api/climate/archive', {}, controller.signal)
      if (isList(body))
        waiting.value = new Set(body.cities.filter(({ ready }) => !ready).map(({ id }) => id))
    } catch {
      // As above.
    }
  })
  onScopeDispose(() => controller.abort())
  return waiting
}
