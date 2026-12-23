import { afterEach, describe, expect, it, vi } from 'vitest'
import { CallSlots, NoSlotError } from './call-slots.js'

afterEach(() => vi.useRealTimers())

/** A call that runs until the test ends it; `started` lists the ones let through. */
function calls() {
  const started: string[] = []
  const ends = new Map<string, () => void>()
  return {
    started,
    call: (name: string) => () => {
      started.push(name)
      return new Promise<string>((resolve) => ends.set(name, () => resolve(name)))
    },
    end: async (name: string) => {
      ends.get(name)!()
      await vi.advanceTimersByTimeAsync(0)
    }
  }
}

describe('CallSlots', () => {
  it('runs `size` calls at a time, the others in the order they came', async () => {
    vi.useFakeTimers()
    const slots = new CallSlots(2, 1000)
    const { started, call, end } = calls()
    const results = ['a', 'b', 'c', 'd'].map((name) => slots.run(call(name)))
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toEqual(['a', 'b'])
    await end('b')
    // The slot of b went to c, so a call that comes now has to wait as well.
    results.push(slots.run(call('e')))
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toEqual(['a', 'b', 'c'])
    await end('a')
    expect(started).toEqual(['a', 'b', 'c', 'd'])
    await end('d')
    expect(started).toEqual(['a', 'b', 'c', 'd', 'e'])
    await end('c')
    await end('e')
    expect(await Promise.all(results)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up on a call that waited too long, without running it or losing the slot', async () => {
    vi.useFakeTimers()
    const slots = new CallSlots(1, 1000)
    const { started, call, end } = calls()
    const first = slots.run(call('first'))
    const late = slots.run(call('late')).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(500)
    const next = slots.run(call('next'))
    await vi.advanceTimersByTimeAsync(499)
    await vi.advanceTimersByTimeAsync(1)
    expect(await late).toBeInstanceOf(NoSlotError)
    // Giving up frees nothing: the first call still runs.
    const newer = slots.run(call('newer'))
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toEqual(['first'])
    // The slot goes past the one that gave up, to the ones still waiting.
    await end('first')
    expect(started).toEqual(['first', 'next'])
    await end('next')
    await end('newer')
    expect(await Promise.all([first, next, newer])).toEqual(['first', 'next', 'newer'])
    // And it is free again.
    void slots.run(call('last'))
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toEqual(['first', 'next', 'newer', 'last'])
  })

  it('frees the slot of a call that fails, and passes its error on', async () => {
    const slots = new CallSlots(1, 1000)
    await expect(slots.run(() => Promise.reject(new Error('down')))).rejects.toThrow('down')
    await expect(
      slots.run(() => {
        throw new Error('at once')
      })
    ).rejects.toThrow('at once')
    expect(await slots.run(() => Promise.resolve('ok'))).toBe('ok')
  })
})
