import type { ClimateArchive } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { isClimateArchive } from '~/utils/climate-archive'

/**
 * The climate archive of a city of the map, by its GeoNames id. Asks once
 * the component is mounted and when the id changes; it grows once a night,
 * so an open page does not ask again. Null asks for nothing.
 */
export function useClimateArchive(id: () => number | null) {
  const archive = shallowRef<ClimateArchive | null>(null)
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  let controller: AbortController | undefined

  async function ask() {
    controller?.abort()
    const current = new AbortController()
    controller = current
    archive.value = null
    failure.value = null
    status.value = 'loading'
    const city = id()
    if (city === null) return
    try {
      const body = await apiGet<unknown>(`/api/climate/archive/${city}`, {}, current.signal)
      if (current.signal.aborted) return
      if (!isClimateArchive(body)) throw new ApiFailure('unknown')
      archive.value = body
      status.value = 'ready'
    } catch (error) {
      if (current.signal.aborted) return
      failure.value =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
      status.value = 'error'
    }
  }

  onMounted(() => {
    void ask()
    watch(id, () => void ask())
  })
  onScopeDispose(() => controller?.abort())

  return { archive, status, failure, retry: () => void ask() }
}
