import { Logger, type INestApplication } from '@nestjs/common'
import { type ForecastResponse, apiErrorSchema, forecastResponseSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { CURRENT_POLICY, FORECAST_POLICY } from '../src/forecast/forecast.service.js'
import { UpstreamError } from '../src/open-meteo/open-meteo.client.js'
import { type App, MemoryStore, createApiApp, fakeClient } from './api-test-app.js'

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

const get = (query: string, forwardedFor = '198.51.100.7') =>
  request(app.getHttpServer()).get(`/api/forecast${query}`).set('X-Forwarded-For', forwardedFor)

/** Puts both entries of the 50.1:19.9 cell in the cache, past their fresh time. */
async function seedStaleCell(): Promise<void> {
  const fresh = await get('?lat=50.06&lon=19.94').expect(200)
  expect(fresh.body).toBeDefined()
  const past = new Date(Date.now() - 1000)
  for (const entry of store.entries.values()) entry.freshUntil = past
}

describe('GET /api/forecast', () => {
  it('serves 48 hours and 16 days for the grid cell, and caches it', async () => {
    const response = await get('?lat=50.06&lon=19.94').expect(200)
    const body = forecastResponseSchema.parse(response.body)
    expect(body.hourly).toHaveLength(48)
    expect(body.daily).toHaveLength(16)
    expect(body.location).toMatchObject({ latitude: 50.1, longitude: 19.9 })
    expect(body.meta.stale).toBe(false)
    expect(client.current).toHaveBeenCalledWith(50.1, 19.9)
    expect(client.forecast).toHaveBeenCalledWith(50.1, 19.9)

    // A nearby point in the same cell: from the cache.
    await get('?lat=50.11&lon=19.91').expect(200)
    expect(client.current).toHaveBeenCalledTimes(1)
    expect(client.forecast).toHaveBeenCalledTimes(1)
  })

  it('lets caches keep it until the first entry expires, with an ETag', async () => {
    const response = await get('?lat=50.06&lon=19.94').expect(200)
    const maxAge = Number(
      /^public, max-age=(\d+)$/.exec(response.headers['cache-control'] ?? '')?.[1]
    )
    // Current conditions expire first (15 min, against 1 h for the forecast).
    expect(maxAge).toBeGreaterThan(CURRENT_POLICY.freshMs / 1000 - 5)
    expect(maxAge).toBeLessThanOrEqual(CURRENT_POLICY.freshMs / 1000)
    expect(FORECAST_POLICY.freshMs).toBeGreaterThan(CURRENT_POLICY.freshMs)
    expect(response.headers.etag).toMatch(/^W\//)

    await get('?lat=50.06&lon=19.94')
      .set('If-None-Match', response.headers.etag as string)
      .expect(304)
  })

  it.each([
    ['an empty latitude', '?lat=&lon=19.94'],
    ['a text latitude', '?lat=abc&lon=19.94'],
    ['a repeated latitude', '?lat=1&lat=2&lon=19.94'],
    ['a latitude above 90', '?lat=91&lon=19.94'],
    ['no longitude', '?lat=50.06']
  ])('answers %s with 400', async (_name, query) => {
    const response = await get(query).expect(400)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({ error: 'Bad Request' })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(client.current).not.toHaveBeenCalled()
  })

  it('answers 503 source_unavailable when the source fails and nothing is cached', async () => {
    client.current.mockRejectedValue(new UpstreamError('unavailable'))
    const response = await get('?lat=50.06&lon=19.94').expect(503)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 503,
      error: 'source_unavailable'
    })
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('serves a stale entry when the source fails', async () => {
    await seedStaleCell()
    client.current.mockRejectedValue(new UpstreamError('unavailable'))
    client.forecast.mockRejectedValue(new UpstreamError('unavailable'))
    const response = await get('?lat=50.06&lon=19.94').expect(200)
    expect((response.body as ForecastResponse).meta.stale).toBe(true)
    expect(response.headers['cache-control']).toBe('no-cache')
  })

  it('answers 502 source_error for a bad response, logging only its kind and status', async () => {
    const cause = new Error('GET https://api.open-meteo.com/v1/forecast?latitude=50.1 failed')
    client.forecast.mockRejectedValue(new UpstreamError('bad_response', 400, { cause }))
    const response = await get('?lat=50.06&lon=19.94').expect(502)
    expect(response.body).toMatchObject({ error: 'source_error' })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(warn).toHaveBeenCalledWith('Open-Meteo bad_response (HTTP 400)')
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/open-meteo\.com|latitude/)
  })

  it('answers 502 source_error when the source data does not fit the forecast shape', async () => {
    client.current.mockResolvedValue({ foo: 1 } as never)
    const response = await get('?lat=50.06&lon=19.94').expect(502)
    expect(response.body).toMatchObject({ error: 'source_error' })
  })

  it('waits for the newer of an entry past its time, and refreshes only that one', async () => {
    await get('?lat=50.06&lon=19.94').expect(200)
    store.entries.get('current:v2:50.1:19.9')!.freshUntil = new Date(Date.now() - 1000)
    const response = await get('?lat=50.06&lon=19.94').expect(200)
    expect((response.body as ForecastResponse).meta.stale).toBe(false)
    expect(response.headers['cache-control']).toMatch(/^public, max-age=/)
    expect(client.current).toHaveBeenCalledTimes(2)
    expect(client.forecast).toHaveBeenCalledTimes(1)
  })

  it('marks the forecast stale when the newer of one entry does not come in time', async () => {
    await get('?lat=50.06&lon=19.94').expect(200)
    store.entries.get('current:v2:50.1:19.9')!.freshUntil = new Date(Date.now() - 1000)
    const newer = await client.current(50.1, 19.9)
    let answer!: () => void
    client.current.mockReturnValueOnce(
      new Promise((resolve) => (answer = () => resolve(newer))) as never
    )
    client.current.mockClear()
    const response = await get('?lat=50.06&lon=19.94').expect(200)
    expect((response.body as ForecastResponse).meta.stale).toBe(true)
    expect(response.headers['cache-control']).toBe('no-cache')
    answer()
    await fetcher.idle()
    expect(client.current).toHaveBeenCalledTimes(1)
    expect(client.forecast).toHaveBeenCalledTimes(1)
  })

  it('answers 503 budget_exhausted with Retry-After when the budget is used up', async () => {
    client.current.mockImplementation(() =>
      Promise.reject(new BudgetExhaustedError(new Date(Date.now() + 30_000)))
    )
    const response = await get('?lat=50.06&lon=19.94').expect(503)
    expect(response.body).toMatchObject({ statusCode: 503, error: 'budget_exhausted' })
    expect(response.headers['retry-after']).toBe('30')
  })

  it('refuses the 11th new cell a minute from one client, but still serves cached ones', async () => {
    for (let i = 0; i < 10; i++) await get(`?lat=${10 + i}&lon=20`).expect(200)
    expect(client.forecast).toHaveBeenCalledTimes(10)

    const refused = await get('?lat=30&lon=20').expect(429)
    expect(refused.body).toMatchObject({ statusCode: 429, error: 'too_many_new_places' })
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    expect(client.forecast).toHaveBeenCalledTimes(10)

    await get('?lat=10&lon=20').expect(200)
    // Another client still gets new cells.
    await get('?lat=30&lon=20', '198.51.100.8').expect(200)
  })

  it('gives the throttler 429 the shared error shape', async () => {
    for (let i = 0; i < 60; i++) await get('?lat=50.06&lon=19.94', '198.51.100.9').expect(200)
    const response = await get('?lat=50.06&lon=19.94', '198.51.100.9').expect(429)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 429,
      error: 'Too Many Requests'
    })
  })

  it('answers 503 within 3 s when the cache store is down, and health still answers', async () => {
    store.failGet = new StorageUnavailableError({ code: 'timeout' })
    const started = Date.now()
    const response = await get('?lat=50.06&lon=19.94').expect(503)
    expect(Date.now() - started).toBeLessThan(3000)
    expect(response.body).toMatchObject({ error: 'source_unavailable' })
    expect(client.current).not.toHaveBeenCalled()

    const health = await request(app.getHttpServer()).get('/api/health').expect(200)
    expect(health.headers['cache-control']).toBe('no-store')
  })

  it('answers an unexpected error with a plain 500, logging no part of its message', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    client.current.mockRejectedValue(
      new Error('Failed query: SELECT secret FROM somewhere\nparams: kraków')
    )
    const response = await get('?lat=50.06&lon=19.94').expect(500)
    expect(response.body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error'
    })
    expect(error).toHaveBeenCalledWith('Unhandled Error', expect.stringMatching(/^\s+at /))
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/secret|kraków/)
  })
})
