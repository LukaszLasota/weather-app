import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DbHealth } from './db-health.js'

const never = () => new Promise<never>(() => {})

describe('DbHealth', () => {
  let warn: ReturnType<typeof vi.spyOn>
  let log: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('is up when the query succeeds, and leaves no timer behind', async () => {
    vi.useFakeTimers()
    await expect(new DbHealth(() => Promise.resolve([])).check()).resolves.toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is down when the query fails', async () => {
    const health = new DbHealth(() => Promise.reject(new Error('ECONNREFUSED')))
    await expect(health.check()).resolves.toBe(false)
  })

  it('is down when the query throws synchronously', async () => {
    const health = new DbHealth(() => {
      throw new Error('pool closed')
    })
    await expect(health.check()).resolves.toBe(false)
  })

  it('is down when the query does not finish within the default 2 s', async () => {
    vi.useFakeTimers()
    const result = new DbHealth(never).check()
    await vi.advanceTimersByTimeAsync(1999)
    let settled = false
    void result.then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(result).resolves.toBe(false)
  })

  it('uses the timeout it was given', async () => {
    vi.useFakeTimers()
    const result = new DbHealth(never, 50).check()
    await vi.advanceTimersByTimeAsync(50)
    await expect(result).resolves.toBe(false)
  })

  it('runs one query for concurrent checks, and a new one afterwards', async () => {
    let calls = 0
    const health = new DbHealth(() => {
      calls++
      return Promise.resolve([])
    })
    await expect(Promise.all([health.check(), health.check(), health.check()])).resolves.toEqual([
      true,
      true,
      true
    ])
    expect(calls).toBe(1)
    await health.check()
    expect(calls).toBe(2)
  })

  it('logs only state changes, with the driver error code under the Drizzle wrapper', async () => {
    const driverError = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
    const refused = new Error('Failed query: SELECT 1', { cause: driverError })
    let up = false
    const health = new DbHealth(() => (up ? Promise.resolve([]) : Promise.reject(refused)))
    await health.check()
    await health.check()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('Database is down: ECONNREFUSED')
    up = true
    await health.check()
    await health.check()
    expect(log).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith('Database is up again')
  })
})
