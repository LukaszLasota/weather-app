import { Logger } from '@nestjs/common'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CacheStore, StoredEntry } from '../cache/cache-store.js'
import { CachedFetcher } from '../cache/cached-fetcher.js'
import { NewPlacesQuota, TooManyNewPlacesError } from '../http/new-places-quota.js'
import { MetricsService } from '../observability/metrics.service.js'
import { mapForecast } from '../open-meteo/mappers.js'
import type { OpenMeteoClient } from '../open-meteo/open-meteo.client.js'
import { ForecastService } from './forecast.service.js'

const file = new URL('../open-meteo/__fixtures__/forecast-krakow.json', import.meta.url)
const loaded = mapForecast(JSON.parse(readFileSync(file, 'utf8')), 50.1, 19.9)
const T0 = Date.parse('2026-12-17T17:00:00Z')
const HOUR = 3_600_000

let now: number
let entries: Map<string, StoredEntry>
let fetcher: CachedFetcher
let service: ForecastService
const source = vi.fn<OpenMeteoClient['forecast']>()
const free = () => {}
const refused = () => {
  throw new TooManyNewPlacesError(new Date(now + 60_000))
}

beforeEach(() => {
  now = T0
  entries = new Map()
  const store: CacheStore = {
    get: (key) => Promise.resolve(entries.get(key)),
    set: (key, entry) => Promise.resolve(void entries.set(key, entry)),
    deleteExpired: () => Promise.resolve(0)
  }
  fetcher = new CachedFetcher(store, () => new Date(now))
  const client = { forecast: source } as unknown as OpenMeteoClient
  service = new ForecastService(fetcher, client, new NewPlacesQuota(), new MetricsService())
  source.mockReset().mockResolvedValue(loaded)
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('the days for someone who can wait', () => {
  it('come from the entry of the pages, loaded once', async () => {
    const { daily, fetchedAt } = await service.daily(50.06, 19.94, free)
    expect(daily).toEqual(loaded.daily)
    expect(fetchedAt).toEqual(new Date(T0))
    now += HOUR / 2
    await service.daily(50.06, 19.94, refused)
    expect(source).toHaveBeenCalledOnce()
  })

  it('are the new ones when the entry is old, however slow the source is', async () => {
    await service.daily(50.06, 19.94, free)
    now += 2 * HOUR
    // A page waits 2 s; the slot, the budget and the write come on top of the call.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    source.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(loaded), 12_000))
    )
    const waiting = service.daily(50.06, 19.94, free)
    await vi.advanceTimersByTimeAsync(12_000)
    vi.useRealTimers()
    expect((await waiting).fetchedAt).toEqual(new Date(now))
  })

  it('are the old ones, with their time, when there are no newer', async () => {
    await service.daily(50.06, 19.94, free)
    now += 2 * HOUR
    expect((await service.daily(50.06, 19.94, refused)).fetchedAt).toEqual(new Date(T0))
    source.mockRejectedValue(new Error('no answer'))
    expect((await service.daily(50.06, 19.94, free)).fetchedAt).toEqual(new Date(T0))
  })

  it('are refused at a new place when the quota is', async () => {
    await expect(service.daily(50.06, 19.94, refused)).rejects.toThrow(TooManyNewPlacesError)
    expect(source).not.toHaveBeenCalled()
  })
})
