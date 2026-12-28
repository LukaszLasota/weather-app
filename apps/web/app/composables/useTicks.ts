import { type ComputedRef, computed, onMounted, onScopeDispose, ref } from 'vue'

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

/** Something that also changes with the time, on a page left open: "today", the hours still to come. */
export function useTimed<T>(get: (now: Date) => T): ComputedRef<T> {
  const now = ref(new Date())
  useTicks(() => (now.value = new Date()))
  return computed(() => get(now.value))
}
