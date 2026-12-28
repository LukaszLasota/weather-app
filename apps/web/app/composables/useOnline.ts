import { onMounted, onScopeDispose, ref } from 'vue'

/**
 * Whether the browser has a network at all; true until the page has hydrated.
 * With one, our server may still be out of reach: only a request can tell.
 */
export function useOnline() {
  const online = ref(true)
  const look = () => (online.value = navigator.onLine)
  onMounted(() => {
    look()
    window.addEventListener('online', look)
    window.addEventListener('offline', look)
  })
  onScopeDispose(() => {
    if (!import.meta.client) return
    window.removeEventListener('online', look)
    window.removeEventListener('offline', look)
  })
  return online
}

/** A browser says that there is a network a moment before anything can be reached through it. */
export const BACK_ONLINE_MS = [0, 3_000, 15_000]

/**
 * Calls `again` when the network comes back, and twice more soon after: it
 * should ask for what is still missing, if anything is.
 */
export function useBackOnline(again: () => void) {
  if (!import.meta.client) return
  let timers: ReturnType<typeof setTimeout>[] = []
  const stop = () => timers.forEach(clearTimeout)
  const start = () => {
    stop()
    timers = BACK_ONLINE_MS.map((ms) => setTimeout(again, ms))
  }
  window.addEventListener('online', start)
  window.addEventListener('offline', stop)
  onScopeDispose(() => {
    stop()
    window.removeEventListener('online', start)
    window.removeEventListener('offline', stop)
  })
}
