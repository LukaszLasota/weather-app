import { describe, expect, it } from 'vitest'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { TooManyNewPlacesError } from '../http/new-places-quota.js'
import { PlaceNotFoundError } from '../open-meteo/open-meteo.client.js'
import { MetricsService } from './metrics.service.js'

describe('MetricsService', () => {
  it('counts cache outcomes per kind of entry', () => {
    const metrics = new MetricsService()
    metrics.recordCache('forecast', 'miss')
    metrics.recordCache('forecast', 'hit')
    metrics.recordCache('forecast', 'hit')
    metrics.recordCache('current', 'stale')
    metrics.recordCache('search', 'error')
    metrics.recordCache('place', 'hit')
    metrics.recordCache('warnings', 'stale')
    expect(metrics.snapshot().cache).toEqual({
      current: { hit: 0, miss: 0, stale: 1, refused: 0, error: 0 },
      forecast: { hit: 2, miss: 1, stale: 0, refused: 0, error: 0 },
      search: { hit: 0, miss: 0, stale: 0, refused: 0, error: 1 },
      place: { hit: 1, miss: 0, stale: 0, refused: 0, error: 0 },
      warnings: { hit: 0, miss: 0, stale: 1, refused: 0, error: 0 },
      rivers: { hit: 0, miss: 0, stale: 0, refused: 0, error: 0 },
      air: { hit: 0, miss: 0, stale: 0, refused: 0, error: 0 },
      airStations: { hit: 0, miss: 0, stale: 0, refused: 0, error: 0 }
    })
  })

  it('counts upstream calls, their errors and budget rejections', () => {
    const metrics = new MetricsService()
    metrics.recordUpstream(true)
    metrics.recordUpstream(false)
    metrics.recordBudgetRejection()
    expect(metrics.snapshot().upstream).toEqual({ calls: 2, errors: 1, budgetRejections: 1 })
  })

  it('tracks a read: its outcome, refused for our limits, error for anything else', async () => {
    const metrics = new MetricsService()
    const later = new Date(Date.now() + 60_000)
    await metrics.track('search', Promise.resolve({ outcome: 'stale' as const }))
    await expect(
      metrics.track('search', Promise.reject(new TooManyNewPlacesError(later)))
    ).rejects.toBeInstanceOf(TooManyNewPlacesError)
    await expect(
      metrics.track('search', Promise.reject(new BudgetExhaustedError(later)))
    ).rejects.toBeInstanceOf(BudgetExhaustedError)
    await expect(metrics.track('search', Promise.reject(new Error('db')))).rejects.toThrow('db')
    expect(metrics.snapshot().cache.search).toEqual({
      hit: 0,
      miss: 0,
      stale: 1,
      refused: 2,
      error: 1
    })
  })

  it('counts a place the source does not know as a miss, not an error', async () => {
    const metrics = new MetricsService()
    await expect(
      metrics.track('place', Promise.reject(new PlaceNotFoundError()))
    ).rejects.toBeInstanceOf(PlaceNotFoundError)
    expect(metrics.snapshot().cache.place).toMatchObject({ miss: 1, error: 0 })
  })

  it('returns a copy that does not change the counters', () => {
    const metrics = new MetricsService()
    metrics.recordCache('forecast', 'hit')
    const snapshot = metrics.snapshot()
    snapshot.cache.forecast.hit = 99
    snapshot.upstream.calls = 99
    expect(metrics.snapshot().cache.forecast.hit).toBe(1)
    expect(metrics.snapshot().upstream.calls).toBe(0)
  })
})
