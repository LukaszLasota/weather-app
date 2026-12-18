import { ref } from 'vue'

export type GeolocationError = 'denied' | 'unavailable' | 'timeout' | 'unsupported'
export type GeolocationStatus = 'idle' | 'locating' | 'done' | 'error'

/** The browser's own limit for a position (the permission prompt does not count). */
const POSITION_TIMEOUT_MS = 10_000
/**
 * Our own limit: some browsers never call back when the permission prompt is
 * dismissed, which would leave the button busy for good.
 */
const GIVE_UP_MS = 60_000

const KINDS: Record<number, GeolocationError> = { 1: 'denied', 2: 'unavailable', 3: 'timeout' }

/**
 * The device position, asked only when the user clicks (never on load).
 * `locate()` rejects with an Error whose message is the error kind.
 */
export function useGeolocation() {
  const status = ref<GeolocationStatus>('idle')
  const error = ref<GeolocationError | null>(null)

  function locate(): Promise<{ lat: number; lon: number }> {
    error.value = null
    status.value = 'locating'
    const geolocation = typeof navigator === 'undefined' ? undefined : navigator.geolocation
    if (!geolocation) {
      error.value = 'unsupported'
      status.value = 'error'
      return Promise.reject(new Error('unsupported'))
    }
    return new Promise((resolve, reject) => {
      let settled = false
      /** The first answer wins: the browser's, or our time limit. */
      const settle = () => {
        if (settled) return false
        settled = true
        clearTimeout(guard)
        return true
      }
      const fail = (kind: GeolocationError) => {
        if (!settle()) return
        error.value = kind
        status.value = 'error'
        reject(new Error(kind))
      }
      const guard = setTimeout(() => fail('timeout'), GIVE_UP_MS)
      // Some embedded browsers throw here instead of calling back.
      try {
        geolocation.getCurrentPosition(
          (position) => {
            if (!settle()) return
            status.value = 'done'
            resolve({ lat: position.coords.latitude, lon: position.coords.longitude })
          },
          (positionError) => fail(KINDS[positionError.code] ?? 'unavailable'),
          { timeout: POSITION_TIMEOUT_MS, maximumAge: 600_000, enableHighAccuracy: false }
        )
      } catch {
        fail('unavailable')
      }
    })
  }

  return { locate, status, error }
}
