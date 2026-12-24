import { afterEach, describe, expect, it, vi } from 'vitest'
import { withLocks } from '../../test/fake-locks'
import { locked } from './locked'

afterEach(() => vi.useRealTimers())

describe('locked', () => {
  withLocks()

  it('runs one at a time, and passes on what comes of it', async () => {
    const log: string[] = []
    const slow = locked(async () => {
      log.push('a starts')
      await new Promise((resolve) => setTimeout(resolve, 5))
      log.push('a ends')
      throw new Error('a')
    })
    const next = locked(() => log.push('b'))
    await expect(slow).rejects.toThrow('a')
    await next
    expect(log).toEqual(['a starts', 'a ends', 'b'])
  })

  it('does not wait for ever for a tab that was put to sleep', async () => {
    vi.useFakeTimers()
    void locked(() => new Promise(() => {}))
    const work = vi.fn(() => 'done')
    const mine = locked(work)
    await vi.advanceTimersByTimeAsync(9_000)
    expect(work).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(mine).resolves.toBe('done')
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('does not interrupt work that takes longer than others wait', async () => {
    vi.useFakeTimers()
    const work = vi.fn(() => new Promise((resolve) => setTimeout(() => resolve('late'), 30_000)))
    const mine = locked(work)
    await vi.advanceTimersByTimeAsync(30_000)
    await expect(mine).resolves.toBe('late')
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('just runs in a browser without locks', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: null })
    await expect(locked(() => 1)).resolves.toBe(1)
  })
})
