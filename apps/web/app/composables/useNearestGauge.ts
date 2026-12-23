import { type NearestGauge, nearPoland } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { isNearestGauge } from '~/utils/rivers'
import type { Coordinates } from './useForecast'

/** `off`: no place yet, or one far from Poland, so there is no Polish gauge to ask for. */
export type GaugeStatus = 'off' | 'loading' | 'ready' | 'error'

/**
 * The IMGW river gauge nearest to a point; `ready` without a gauge means
 * there is none within 20 km. Asks after the component is mounted and when
 * the point changes. The card says when the level was measured, so a page
 * left open does not ask again.
 */
export function useNearestGauge(point: () => Coordinates | null) {
  const gauge = shallowRef<NearestGauge | null>(null)
  const status = ref<GaugeStatus>('off')
  let controller: AbortController | undefined

  async function ask() {
    controller?.abort()
    gauge.value = null
    const target = point()
    if (!target || !nearPoland(target.latitude, target.longitude)) {
      status.value = 'off'
      return
    }
    const current = new AbortController()
    controller = current
    status.value = 'loading'
    try {
      const body = await apiGet<unknown>(
        '/api/rivers/nearest',
        { lat: target.latitude, lon: target.longitude },
        current.signal
      )
      if (current.signal.aborted) return
      if (!isNearestGauge(body)) throw new ApiFailure('unknown')
      gauge.value = body.gauge
      status.value = 'ready'
    } catch {
      if (!current.signal.aborted) status.value = 'error'
    }
  }

  onMounted(() => {
    void ask()
    watch(
      () => {
        const target = point()
        return target ? `${target.latitude},${target.longitude}` : ''
      },
      () => void ask()
    )
  })
  onScopeDispose(() => controller?.abort())

  return { gauge, status }
}
