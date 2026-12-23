import { Injectable } from '@nestjs/common'
import type { CacheCounts } from '@weatherhub/shared'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { TooManyNewPlacesError } from '../http/new-places-quota.js'
import { noteCacheOutcome } from '../http/request-context.js'
import { PlaceNotFoundError } from '../open-meteo/open-meteo.client.js'

/**
 * How a request got one cache entry. A place the source does not know is a
 * `miss` (the source answered). Without it: `refused` when our own
 * limits said no (the call budget, a 429 from the source or the block it set, the client's new-places
 * quota), `error` when the source or the database failed.
 */
export type CacheOutcome = 'hit' | 'miss' | 'stale' | 'refused' | 'error'
export type CacheKind =
  'current' | 'forecast' | 'search' | 'place' | 'warnings' | 'rivers' | 'air' | 'airStations'

export interface MetricsSnapshot {
  cache: Record<CacheKind, CacheCounts>
  upstream: { calls: number; errors: number; budgetRejections: number }
}

const emptyCounts = (): CacheCounts => ({ hit: 0, miss: 0, stale: 0, refused: 0, error: 0 })

/**
 * Counters in memory since the process started, for GET /api/status. One
 * process serves the API, so they are its whole picture; a restart zeroes them.
 */
@Injectable()
export class MetricsService {
  private readonly cache: Record<CacheKind, CacheCounts> = {
    current: emptyCounts(),
    forecast: emptyCounts(),
    search: emptyCounts(),
    place: emptyCounts(),
    warnings: emptyCounts(),
    rivers: emptyCounts(),
    air: emptyCounts(),
    airStations: emptyCounts()
  }
  private readonly upstream = { calls: 0, errors: 0, budgetRejections: 0 }

  recordCache(kind: CacheKind, outcome: CacheOutcome): void {
    this.cache[kind][outcome]++
  }

  /**
   * Waits for a cache read of `kind` and counts how it went, also on the
   * current request for its log line. A read that fails counts as `refused`
   * or `error` (see CacheOutcome).
   */
  async track<T extends { outcome: 'hit' | 'miss' | 'stale' }>(
    kind: CacheKind,
    read: Promise<T>
  ): Promise<T> {
    let outcome: CacheOutcome = 'error'
    try {
      const result = await read
      outcome = result.outcome
      return result
    } catch (err) {
      if (err instanceof BudgetExhaustedError || err instanceof TooManyNewPlacesError)
        outcome = 'refused'
      // The source answered; there is just no such place.
      else if (err instanceof PlaceNotFoundError) outcome = 'miss'
      throw err
    } finally {
      this.recordCache(kind, outcome)
      noteCacheOutcome(outcome)
    }
  }

  /** One call sent to Open-Meteo; `ok` when it gave usable data. */
  recordUpstream(ok: boolean): void {
    this.upstream.calls++
    if (!ok) this.upstream.errors++
  }

  /** A call not sent: the budget was used up or a block from a 429 was on. */
  recordBudgetRejection(): void {
    this.upstream.budgetRejections++
  }

  /** A copy: changing it does not change the counters. */
  snapshot(): MetricsSnapshot {
    return {
      cache: {
        current: { ...this.cache.current },
        forecast: { ...this.cache.forecast },
        search: { ...this.cache.search },
        place: { ...this.cache.place },
        warnings: { ...this.cache.warnings },
        rivers: { ...this.cache.rivers },
        air: { ...this.cache.air },
        airStations: { ...this.cache.airStations }
      },
      upstream: { ...this.upstream }
    }
  }
}
