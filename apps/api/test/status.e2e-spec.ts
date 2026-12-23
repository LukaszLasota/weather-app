import type { INestApplication } from '@nestjs/common'
import { statusResponseSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { UpstreamError } from '../src/open-meteo/open-meteo.client.js'
import { type App, MemoryStore, createApiApp, fakeBudget, fakeClient } from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let client: ReturnType<typeof fakeClient>
let budget: ReturnType<typeof fakeBudget>

beforeEach(async () => {
  client = fakeClient()
  budget = fakeBudget()
  ;({ app, fetcher } = await createApiApp(new MemoryStore(), client, { budget }))
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
})

const server = () => app.getHttpServer()
const status = async () => {
  const response = await request(server()).get('/api/status').expect(200)
  expect(response.headers['cache-control']).toBe('no-store')
  return statusResponseSchema.parse(response.body)
}

describe('GET /api/status', () => {
  it('counts a forecast miss and then a hit', async () => {
    await request(server()).get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    await request(server()).get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    const body = await status()
    expect(body.cache.forecast).toEqual({ hit: 1, miss: 1, stale: 0, refused: 0, error: 0 })
    expect(body.cache.current).toEqual({ hit: 1, miss: 1, stale: 0, refused: 0, error: 0 })
    expect(body.cache.search).toEqual({ hit: 0, miss: 0, stale: 0, refused: 0, error: 0 })
    expect(body.version).toBe('9.9.9')
    expect(body.memoryRssMb).toBeGreaterThan(0)
  })

  it('counts entries our limits refused apart from failures', async () => {
    client.forecast.mockRejectedValueOnce(new BudgetExhaustedError(new Date(Date.now() + 60_000)))
    await request(server()).get('/api/forecast?lat=50.06&lon=19.94').expect(503)
    const body = await status()
    expect(body.cache.forecast).toMatchObject({ refused: 1, error: 0 })
    expect(body.cache.current).toMatchObject({ miss: 1, error: 0 })
  })

  it('counts an entry that could not be served as an error', async () => {
    client.current.mockRejectedValue(new UpstreamError('unavailable'))
    await request(server()).get('/api/forecast?lat=50.06&lon=19.94').expect(503)
    await request(server()).get('/api/places/search?q=Krak%C3%B3w&lang=pl').expect(200)
    const body = await status()
    expect(body.cache.current.error).toBe(1)
    expect(body.cache.forecast.miss).toBe(1)
    expect(body.cache.search.miss).toBe(1)
  })

  it('counts place lookups, a place the source does not know as a miss', async () => {
    await request(server()).get('/api/places/3094802?lang=pl').expect(200)
    await request(server()).get('/api/places/3094802?lang=pl').expect(200)
    await request(server()).get('/api/places/999999999?lang=pl').expect(404)
    const body = await status()
    expect(body.cache.place).toEqual({ hit: 1, miss: 2, stale: 0, refused: 0, error: 0 })
  })

  it('shows the budget usage and a block still on', async () => {
    const usage = await budget.usage(new Date())
    budget.usage.mockResolvedValue({
      windows: { ...usage.windows, hour: { used: 12.5, limit: 2500 } },
      blockedUntil: new Date('2026-12-17T13:00:00.000Z')
    })
    const body = await status()
    expect(body.budget?.hour).toEqual({ used: 12.5, limit: 2500 })
    expect(body.budget?.month).toEqual({ used: 0, limit: 150_000 })
    expect(body.blockedUntil).toBe('2026-12-17T13:00:00.000Z')
  })

  it('answers 200 with no budget when the database does not answer', async () => {
    budget.usage.mockRejectedValue(new StorageUnavailableError({ code: 'timeout' }))
    const body = await status()
    expect(body.budget).toBeNull()
    expect(body.blockedUntil).toBeNull()
  })

  it('is counted by the per-address limit', async () => {
    const get = () => request(server()).get('/api/status').set('X-Forwarded-For', '198.51.100.20')
    for (let i = 0; i < 60; i++) await get().expect(200)
    await get().expect(429)
  })
})
