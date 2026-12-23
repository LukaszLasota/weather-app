import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HeldValue } from './held-value.js'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const POLICY = { freshMs: 10_000, staleMs: 60_000 }
const PAUSE = 5_000

let load: ReturnType<typeof vi.fn<() => Promise<string>>>
let value: HeldValue<string>
const later = (ms: number) => vi.setSystemTime(Date.now() + ms)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  load = vi.fn<() => Promise<string>>().mockResolvedValue('first')
  value = new HeldValue(load, POLICY, PAUSE)
})
afterEach(() => vi.useRealTimers())

describe('HeldValue', () => {
  it('loads once while fresh, also for callers at the same time', async () => {
    const [a, b] = await Promise.all([value.get(), value.get()])
    expect(a).toEqual({
      value: 'first',
      fetchedAt: new Date(NOW),
      freshUntil: new Date(NOW + POLICY.freshMs),
      stale: false,
      outcome: 'miss'
    })
    expect(b).toEqual(a)
    later(POLICY.freshMs - 1)
    expect(await value.get()).toMatchObject({ value: 'first', outcome: 'hit' })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('gives the new value once the old one is past its time, not the old one', async () => {
    await value.get()
    load.mockResolvedValue('second')
    later(POLICY.freshMs)
    // Also for a caller that comes while it loads.
    for (const result of await Promise.all([value.get(), value.get()]))
      expect(result).toMatchObject({ value: 'second', stale: false, outcome: 'miss' })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('falls back to the old value after a failed load, until it is too old', async () => {
    await value.get()
    load.mockRejectedValue(new Error('down'))
    later(POLICY.freshMs)
    expect(await value.get()).toMatchObject({ value: 'first', stale: true, outcome: 'stale' })
    later(PAUSE - 1)
    expect(await value.get()).toMatchObject({ value: 'first', stale: true })
    expect(load).toHaveBeenCalledTimes(2)
    later(POLICY.staleMs - PAUSE)
    expect(await value.get()).toMatchObject({ value: 'first', stale: true })
    later(1)
    await expect(value.get()).rejects.toThrow('down')
  })

  it('leaves the source alone for a while after a failure, then tries again', async () => {
    const error = new Error('down')
    load.mockRejectedValue(error)
    await expect(value.get()).rejects.toBe(error)
    later(PAUSE - 1)
    await expect(value.get()).rejects.toBe(error)
    expect(load).toHaveBeenCalledTimes(1)
    load.mockResolvedValue('back')
    later(1)
    expect(await value.get()).toMatchObject({ value: 'back', outcome: 'miss' })
  })
})
