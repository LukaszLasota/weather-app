import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BudgetService } from '../budget/budget.service.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import {
  CLEANUP_EVERY_MS,
  CacheCleanupService,
  FIRST_CLEANUP_AFTER_MS
} from './cache-cleanup.service.js'
import type { CacheStore } from './cache-store.js'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function setup() {
  const store = { deleteExpired: vi.fn(() => Promise.resolve(3)) }
  const budget = { cleanup: vi.fn(() => Promise.resolve(2)) }
  const service = new CacheCleanupService(
    store as unknown as CacheStore,
    budget as unknown as BudgetService
  )
  return { store, budget, service }
}

describe('CacheCleanupService', () => {
  it('cleans a minute after start, then every hour until shutdown', async () => {
    vi.useFakeTimers()
    const { store, budget, service } = setup()
    service.onModuleInit()
    await vi.advanceTimersByTimeAsync(FIRST_CLEANUP_AFTER_MS)
    expect(store.deleteExpired).toHaveBeenCalledWith(expect.any(Date), 1000)
    expect(budget.cleanup).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CLEANUP_EVERY_MS - FIRST_CLEANUP_AFTER_MS)
    expect(budget.cleanup).toHaveBeenCalledTimes(2)
    service.onApplicationShutdown()
    await vi.advanceTimersByTimeAsync(CLEANUP_EVERY_MS)
    expect(budget.cleanup).toHaveBeenCalledTimes(2)
  })

  it('runs the budget cleanup even when the cache cleanup fails, and only logs', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const { store, budget, service } = setup()
    store.deleteExpired.mockRejectedValue(new StorageUnavailableError({ code: 'timeout' }))
    await service.run()
    expect(budget.cleanup).toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('Cache cleanup failed: StorageUnavailableError')
  })
})
