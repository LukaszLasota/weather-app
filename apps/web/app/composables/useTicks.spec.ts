import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ComputedRef, defineComponent, h, nextTick } from 'vue'
import { TICK_MS, useTicks, useTimed } from './useTicks'

function mounted<T>(setup: () => T) {
  let result!: T
  const wrapper = mount(
    defineComponent({
      setup() {
        result = setup()
        return () => h('div')
      }
    })
  )
  return { result, wrapper }
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-17T22:59:50Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useTicks', () => {
  it('looks every half a minute and when the tab is seen again, until it is gone', () => {
    const look = vi.fn()
    const { wrapper } = mounted(() => useTicks(look))
    expect(look).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2 * TICK_MS)
    expect(look).toHaveBeenCalledTimes(2)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(look).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    vi.advanceTimersByTime(2 * TICK_MS)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(look).toHaveBeenCalledTimes(3)
  })
})

describe('useTimed', () => {
  it('changes with the time', async () => {
    const day = mounted<ComputedRef<string>>(() =>
      useTimed((now) => new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10))
    )
    expect(day.result.value).toBe('2026-12-17')
    vi.advanceTimersByTime(TICK_MS)
    await nextTick()
    expect(day.result.value).toBe('2026-12-18')
    day.wrapper.unmount()
  })
})
