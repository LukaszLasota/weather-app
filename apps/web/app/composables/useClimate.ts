import type { ClimateResponse } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { isClimate } from '~/utils/climate'
import type { Coordinates } from './useForecast'

export type ClimateStatus = 'loading' | 'ready' | 'error'

/** How often to ask again while the ERA5 normals are being prepared. */
export const CLIMATE_POLL_MS = 15_000
/** Asking again stops after this long (the API gives a cell 5 minutes at most). */
export const CLIMATE_POLL_LIMIT_MS = 6 * 60_000

/** Whether the answer will change by itself soon: normals queued, or a stand-in for them. */
export const isPending = (climate: ClimateResponse) =>
  climate.normals.status === 'preparing' ||
  (climate.normals.status === 'ready' && climate.normals.pending)

/**
 * The climate of a point (recent days, the week ahead and the 1991–2020
 * normals). Asks after the component is mounted and when the point changes.
 * While the normals are prepared it asks again every 15 s, keeping the
 * answer on screen; a failure then stops asking and keeps it too. A limit
 * (`unavailable` with its time) is not asked about again by itself.
 */
export function useClimate(point: () => Coordinates | null) {
  const climate = shallowRef<ClimateResponse | null>(null)
  const status = ref<ClimateStatus>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let startedAt = 0
  let active = true

  function stop() {
    controller?.abort()
    clearTimeout(timer)
  }

  async function ask(again: boolean) {
    stop()
    const target = point()
    const current = new AbortController()
    controller = current
    if (!again) {
      climate.value = null
      failure.value = null
      status.value = 'loading'
      startedAt = Date.now()
    }
    if (!target) return
    try {
      const body = await apiGet<unknown>(
        '/api/climate',
        { lat: target.latitude, lon: target.longitude },
        current.signal
      )
      if (current.signal.aborted || !active) return
      if (!isClimate(body)) throw new ApiFailure('unknown')
      climate.value = body
      status.value = 'ready'
      if (isPending(body) && Date.now() - startedAt < CLIMATE_POLL_LIMIT_MS) {
        timer = setTimeout(() => void ask(true), CLIMATE_POLL_MS)
      }
    } catch (error) {
      if (current.signal.aborted || !active) return
      // A failed second look leaves the first answer on screen.
      if (again && climate.value) return
      failure.value =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
      status.value = 'error'
    }
  }

  onMounted(() => {
    void ask(false)
    watch(
      () => {
        const target = point()
        return target ? `${target.latitude},${target.longitude}` : ''
      },
      () => void ask(false)
    )
  })
  onScopeDispose(() => {
    active = false
    stop()
  })

  return { climate, status, failure, retry: () => void ask(false) }
}
