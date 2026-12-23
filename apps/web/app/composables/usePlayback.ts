import { onScopeDispose, ref, type Ref } from 'vue'

/** How long each hour stays on the map while playing. */
export const PLAY_STEP_MS = 700

/**
 * Moves `position` one step at a time up to `last`, then stops. It starts only
 * when asked to, never by itself (so nothing moves against reduced motion);
 * started at the end, it goes back to the beginning.
 */
export function usePlayback(position: Ref<number>, last: () => number) {
  const playing = ref(false)
  let timer: ReturnType<typeof setInterval> | undefined

  function stop() {
    clearInterval(timer)
    playing.value = false
  }

  function step() {
    if (position.value < last()) position.value += 1
    if (position.value >= last()) stop()
  }

  function toggle() {
    if (playing.value) return stop()
    if (position.value >= last()) position.value = 0
    playing.value = true
    timer = setInterval(step, PLAY_STEP_MS)
  }

  onScopeDispose(stop)
  return { playing, toggle, stop }
}
