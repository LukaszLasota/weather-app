import { Logger, type INestApplication } from '@nestjs/common'
import {
  MAP_CITIES,
  apiErrorSchema,
  mapCitiesResponseSchema,
  roundToGrid
} from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { FORECAST_POLICY } from '../src/forecast/forecast.service.js'
import { MAP_LIMITS, MapQuota, PARTIAL_MAX_AGE_SECONDS } from '../src/map/map.service.js'
import { mapForecast } from '../src/open-meteo/mappers.js'
import {
  MAX_CONCURRENT_CALLS,
  OpenMeteoClient,
  UpstreamError
} from '../src/open-meteo/open-meteo.client.js'
import type { BudgetService } from '../src/budget/budget.service.js'
import { TooManyNewPlacesError } from '../src/http/new-places-quota.js'
import { MetricsService } from '../src/observability/metrics.service.js'
import { type App, MemoryStore, createApiApp, fakeClient } from './api-test-app.js'
import { fixture } from './open-meteo-fixtures.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let store: MemoryStore
let client: ReturnType<typeof fakeClient>
let warn: ReturnType<typeof spyOnWarn>
const spyOnWarn = () => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})

beforeEach(async () => {
  warn = spyOnWarn()
  store = new MemoryStore()
  client = fakeClient()
  ;({ app, fetcher } = await createApiApp(store, client))
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.restoreAllMocks()
})

const get = (path = '/api/map/cities') =>
  request(app.getHttpServer()).get(path).set('X-Forwarded-For', '198.51.100.7')
const recorded = (lat: number, lon: number) => mapForecast(fixture('forecast-krakow'), lat, lon)
const krakow = MAP_CITIES.find((c) => c.name.pl === 'Kraków')!
const isKrakow = (lat: number, lon: number) =>
  lat === roundToGrid(krakow.latitude) && lon === roundToGrid(krakow.longitude)

describe('GET /api/map/cities', () => {
  it('serves 48 hours for every city in one request of a new visitor', async () => {
    const response = await get('/api/map/cities?lang=pl').expect(200)
    const body = mapCitiesResponseSchema.parse(response.body)
    expect(body.cities.map((c) => c.name)).toEqual(MAP_CITIES.map((c) => c.name.pl))
    const hour = recorded(50.1, 19.9).hourly[0]!
    expect(body.cities[1]!.forecast!.hourly).toHaveLength(48)
    expect((response.body as typeof body).cities[1]!.forecast!.hourly[0]).toEqual({
      time: hour.time,
      temperature: hour.temperature,
      precipitation: hour.precipitation,
      weatherCode: hour.weatherCode
    })
    expect(body.meta.stale).toBe(false)
    const maxAge = Number(
      /^public, max-age=(\d+)$/.exec(response.headers['cache-control'] ?? '')?.[1]
    )
    expect(maxAge).toBeGreaterThan(FORECAST_POLICY.freshMs / 1000 - 10)
  })

  it('names the cities in English by default and rejects another language', async () => {
    const response = await get().expect(200)
    expect(mapCitiesResponseSchema.parse(response.body).cities[0]!.name).toBe('Warsaw')
    await get('/api/map/cities?lang=de').expect(400)
  })

  it('calls the source for the hourly forecast only, once per city', async () => {
    await get().expect(200)
    await get().expect(200)
    expect(client.forecast).toHaveBeenCalledTimes(MAP_CITIES.length)
    expect(client.current).not.toHaveBeenCalled()
  })

  it('shares its cache with the forecast of a city, and leaves the quota of new places alone', async () => {
    await get().expect(200)
    await get(`/api/forecast?lat=${krakow.latitude}&lon=${krakow.longitude}`).expect(200)
    expect(client.forecast).toHaveBeenCalledTimes(MAP_CITIES.length)
    // Kraków's current conditions took one of the 10 new places a minute.
    for (let i = 0; i < 9; i++) await get(`/api/forecast?lat=${10 + i}&lon=20`).expect(200)
    await get('/api/forecast?lat=30&lon=20').expect(429)
  })

  it('sends the source a few calls at a time', async () => {
    let running = 0
    let most = 0
    const real = new OpenMeteoClient(
      {
        reserve: () => Promise.resolve(),
        record: () => Promise.resolve()
      } as unknown as BudgetService,
      new MetricsService(),
      async () => {
        most = Math.max(most, ++running)
        await new Promise((resolve) => setTimeout(resolve, 5))
        running--
        return Response.json(fixture('forecast-krakow'))
      }
    )
    const other = await createApiApp(
      new MemoryStore(),
      real as unknown as ReturnType<typeof fakeClient>
    )
    try {
      const response = await request(other.app.getHttpServer()).get('/api/map/cities').expect(200)
      const { cities } = mapCitiesResponseSchema.parse(response.body)
      expect(cities.every((c) => c.forecast !== null)).toBe(true)
      expect(most).toBe(MAX_CONCURRENT_CALLS)
    } finally {
      await other.app.close()
    }
  })

  it('gives each city the offset of its own forecast', async () => {
    // Fetched before and after a clock change.
    client.forecast.mockImplementation((lat, lon) => {
      const forecast = recorded(lat, lon)
      if (isKrakow(lat, lon)) forecast.location.utcOffsetSeconds = 7200
      return Promise.resolve(forecast)
    })
    const response = await get().expect(200)
    const { cities } = mapCitiesResponseSchema.parse(response.body)
    for (const { id, forecast } of cities)
      expect(forecast?.utcOffsetSeconds).toBe(id === krakow.id ? 7200 : 3600)
  })

  it('gives null for a city the source fails for, cached for a minute at most', async () => {
    client.forecast.mockImplementation((lat, lon) =>
      isKrakow(lat, lon)
        ? Promise.reject(new UpstreamError('unavailable'))
        : Promise.resolve(recorded(lat, lon))
    )
    const response = await get().expect(200)
    const { cities } = mapCitiesResponseSchema.parse(response.body)
    expect(cities.filter((c) => c.forecast === null).map((c) => c.id)).toEqual([krakow.id])
    expect(response.headers['cache-control']).toBe(`public, max-age=${PARTIAL_MAX_AGE_SECONDS}`)
    expect(warn).toHaveBeenCalledWith('Map without 1 of 21 cities: UpstreamError')
  })

  it('serves stale forecasts with the oldest fetch time when the source fails', async () => {
    await get().expect(200)
    const oldest = new Date(Date.now() - 7_200_000)
    const entry = store.entries.get('forecast:v1:50.1:19.9')!
    entry.fetchedAt = oldest
    entry.freshUntil = new Date(Date.now() - 1000)
    client.forecast.mockRejectedValue(new UpstreamError('unavailable'))
    const response = await get().expect(200)
    const { cities, meta } = mapCitiesResponseSchema.parse(response.body)
    expect(cities.every((c) => c.forecast !== null)).toBe(true)
    expect(meta).toEqual({
      fetchedAt: oldest.toISOString(),
      stale: true
    })
    expect(response.headers['cache-control']).toBe('no-cache')
  })

  it('does not wait for the newer forecast of a city, unlike the page of a place', async () => {
    const start = Date.parse('2026-12-23T12:00:10Z')
    vi.useFakeTimers({ toFake: ['Date'], now: start })
    try {
      await get().expect(200)
      store.entries.get('forecast:v1:50.1:19.9')!.freshUntil = new Date(start + 1000)
      // The next minute, with a quota of its own.
      vi.setSystemTime(start + 60_000)
      const response = await get().expect(200)
      expect(mapCitiesResponseSchema.parse(response.body).meta.stale).toBe(true)
      await fetcher.idle()
      expect(client.forecast).toHaveBeenCalledTimes(MAP_CITIES.length + 1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says stale when cities expire while another one is loading', async () => {
    const start = Date.parse('2026-12-23T12:00:10Z')
    vi.useFakeTimers({ toFake: ['Date'], now: start })
    try {
      client.forecast.mockImplementation(async (lat, lon) => {
        if (isKrakow(lat, lon)) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          vi.setSystemTime(start + FORECAST_POLICY.freshMs)
        }
        return recorded(lat, lon)
      })
      const response = await get().expect(200)
      expect(mapCitiesResponseSchema.parse(response.body).meta.stale).toBe(true)
      expect(response.headers['cache-control']).toBe('no-cache')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops asking a source that keeps failing, whoever the visitors are', async () => {
    client.forecast.mockRejectedValue(new UpstreamError('unavailable'))
    const from = (n: number) =>
      request(app.getHttpServer()).get('/api/map/cities').set('X-Forwarded-For', `198.51.100.${n}`)
    // Not across a minute's end, where the quota starts again.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:10Z') })
    try {
      const failed = await from(1).expect(503)
      expect(apiErrorSchema.parse(failed.body).error).toBe('source_unavailable')
      const refused = await from(2).expect(503)
      expect(apiErrorSchema.parse(refused.body).error).toBe('budget_exhausted')
      expect(refused.headers['retry-after']).toBe('50')
      expect(client.forecast).toHaveBeenCalledTimes(MAP_LIMITS.minute)
      expect(warn).toHaveBeenCalledWith('Map without 21 of 21 cities: BudgetExhaustedError')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps every hourly refresh of the day after 8 hours of an outage', () => {
    let now = 0
    const quota = new MapQuota(MAP_LIMITS, () => now)
    const loads = (hour: number, wanted: number) => {
      let taken = 0
      for (let minute = 0; minute < 60; minute++)
        for (let i = 0; i < MAP_CITIES.length && taken < wanted; i++) {
          now = Date.UTC(2026, 11, 23, hour, minute)
          try {
            quota.take('map')
            taken++
          } catch (error) {
            expect(error).toBeInstanceOf(TooManyNewPlacesError)
          }
        }
      return taken
    }
    for (let hour = 0; hour < 8; hour++) expect(loads(hour, Infinity)).toBe(MAP_LIMITS.hour)
    for (let hour = 8; hour < 24; hour++)
      expect(loads(hour, MAP_CITIES.length)).toBe(MAP_CITIES.length)
  })

  it('answers with the error when no city has a forecast', async () => {
    client.forecast.mockImplementation(() =>
      Promise.reject(new BudgetExhaustedError(new Date(Date.now() + 30_000)))
    )
    const refused = await get().expect(503)
    expect(apiErrorSchema.parse(refused.body).error).toBe('budget_exhausted')
    expect(refused.headers['retry-after']).toBe('30')

    store.failGet = new StorageUnavailableError({ code: 'timeout' })
    const down = await get().expect(503)
    expect(apiErrorSchema.parse(down.body).error).toBe('source_unavailable')
    expect(down.headers['cache-control']).toBe('no-store')
  })

  it('does not hide a bug behind a missing city', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    client.forecast.mockImplementation((lat, lon) =>
      isKrakow(lat, lon)
        ? Promise.reject(new TypeError('bug'))
        : Promise.resolve(recorded(lat, lon))
    )
    await get().expect(500)
  })
})
