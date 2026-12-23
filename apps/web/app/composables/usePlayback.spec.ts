import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { PLAY_STEP_MS, usePlayback } from './usePlayback'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('usePlayback', () => {
  it('does nothing until it is started, then steps to the end and stops', () => {
    const position = ref(0)
    const { playing, toggle } = usePlayback(position, () => 3)
    vi.advanceTimersByTime(PLAY_STEP_MS * 5)
    expect(position.value).toBe(0)
    toggle()
    vi.advanceTimersByTime(PLAY_STEP_MS * 2)
    expect([position.value, playing.value]).toEqual([2, true])
    vi.advanceTimersByTime(PLAY_STEP_MS * 5)
    expect([position.value, playing.value]).toEqual([3, false])
  })

  it('pauses where it is, and starts over from the end', () => {
    const position = ref(1)
    const { playing, toggle } = usePlayback(position, () => 3)
    toggle()
    vi.advanceTimersByTime(PLAY_STEP_MS)
    toggle()
    vi.advanceTimersByTime(PLAY_STEP_MS * 5)
    expect([position.value, playing.value]).toEqual([2, false])
    position.value = 3
    toggle()
    expect([position.value, playing.value]).toEqual([0, true])
  })

  it('stops with the component', () => {
    const position = ref(0)
    const scope = effectScope()
    scope.run(() => usePlayback(position, () => 9).toggle())
    scope.stop()
    vi.advanceTimersByTime(PLAY_STEP_MS * 5)
    expect(position.value).toBe(0)
  })
})
