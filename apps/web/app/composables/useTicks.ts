import { onMounted, onScopeDispose } from 'vue'

export const TICK_MS = 30_000

/**
 * Calls `look` every half a minute and when the tab is seen again, for what
 * is due at some time. A look goes by the clock: one long timer would stop
 * while the computer sleeps.
 */
export function useTicks(look: () => void) {
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    timer = setInterval(look, TICK_MS)
    document.addEventListener('visibilitychange', look)
  })
  onScopeDispose(() => {
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', look)
  })
}
