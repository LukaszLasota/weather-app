import { afterEach, describe, expect, it, vi } from 'vitest'
import { DbHealth } from './db-health.js'

describe('DbHealth', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is up when the query succeeds', async () => {
    await expect(new DbHealth(() => Promise.resolve([])).check()).resolves.toBe(true)
  })

  it('is down when the query fails', async () => {
    const health = new DbHealth(() => Promise.reject(new Error('ECONNREFUSED')))
    await expect(health.check()).resolves.toBe(false)
  })

  it('is down when the query does not finish within the timeout', async () => {
    vi.useFakeTimers()
    const result = new DbHealth(() => new Promise(() => {})).check()
    await vi.advanceTimersByTimeAsync(1999)
    let settled = false
    void result.then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(result).resolves.toBe(false)
  })
})
