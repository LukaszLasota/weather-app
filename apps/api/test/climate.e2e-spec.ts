import { Logger, type INestApplication } from '@nestjs/common'
import { apiErrorSchema, climateResponseSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { ClimatePreparer } from '../src/climate/climate-preparer.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { UpstreamError } from '../src/open-meteo/open-meteo.client.js'
import {
  type App,
  MemoryNormals,
  MemoryStore,
  createApiApp,
  dailySeries,
  fakeBudget,
  fakeClient,
  fakeGeo,
  fakePower
} from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let client: ReturnType<typeof fakeClient>
let normals: MemoryNormals
let preparer: ClimatePreparer
let power: ReturnType<typeof fakePower>

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  client = fakeClient()
  normals = new MemoryNormals()
  power = fakePower()
  ;({ app, fetcher } = await createApiApp(
    new MemoryStore(),
    client,
    fakeBudget(),
    fakeGeo(),
    normals,
    power
  ))
  preparer = app.get(ClimatePreparer)
})
afterEach(async () => {
  await preparer.idle()
  await fetcher.idle()
  await app.close()
  vi.restoreAllMocks()
})

const get = (query: string, forwardedFor = '198.51.100.7') =>
  request(app.getHttpServer()).get(`/api/climate${query}`).set('X-Forwarded-For', forwardedFor)

// Some cases work out the normals of a cell (366 days from 30 years): under
// a second alone each, but two passed the default 5 s in the full gate
// on a loaded machine.
describe('GET /api/climate', { timeout: 20_000 }, () => {
  it('prepares the normals of a new cell, then serves the days with them', async () => {
    const first = await get('?lat=50.06&lon=19.94').expect(200)
    const body = climateResponseSchema.parse(first.body)
    expect(body.normals).toEqual({ status: 'preparing' })
    expect(first.headers['cache-control']).toBe('no-store')
    expect(body.days).toHaveLength(38)
    expect(body.days.every((day) => day.normal === null)).toBe(true)
    expect(body.days[0]!.actual.temperatureMax).toBe(4)
    expect(body.days.map((day) => day.forecast).indexOf(true)).toBe(30)
    expect(body.location).toMatchObject({
      latitude: 50.1,
      longitude: 19.9,
      timezone: 'Europe/Warsaw'
    })
    expect(client.recentDaily).toHaveBeenCalledWith(50.1, 19.9)

    await preparer.idle()
    // The ERA5 cell of the point, in six calls.
    expect(client.archiveDaily).toHaveBeenCalledTimes(6)
    expect(client.archiveDaily.mock.calls[0]!.slice(0, 2)).toEqual([50, 20])

    const second = await get('?lat=50.06&lon=19.94').expect(200)
    const ready = climateResponseSchema.parse(second.body)
    expect(ready.normals).toEqual({
      status: 'ready',
      source: 'era5',
      period: { from: 1991, to: 2020 },
      cell: { latitude: 50, longitude: 20 },
      pending: false
    })
    expect(ready.days[0]!.normal).toMatchObject({
      temperatureMax: { mean: 4, p10: 4, p90: 4, record: 4, recordYear: 1991 },
      precipitation: { mean: 1.5, wetShare: 1 }
    })
    expect(second.headers['cache-control']).toMatch(/^public, max-age=\d+$/)
    // The recent days come from the cache.
    expect(client.recentDaily).toHaveBeenCalledTimes(1)
  })

  it('takes a cell from the client quota once, and says when to come back', async () => {
    await get('?lat=50&lon=20').expect(200)
    await get('?lat=50&lon=20').expect(200)
    await get('?lat=51&lon=20').expect(200)
    const states: string[] = []
    for (const lat of [52, 53]) {
      const response = await get(`?lat=${lat}&lon=20`).expect(200)
      states.push(climateResponseSchema.parse(response.body).normals.status)
    }
    // The third new cell hits the minute limit (2), or, past the turn of a
    // minute, the fourth hits the hour limit (3).
    expect(states).toContain('unavailable')
    expect(states.at(-1)).toBe('unavailable')
    // Another client may still ask for it.
    const other = await get('?lat=53&lon=20', '203.0.113.9').expect(200)
    expect(climateResponseSchema.parse(other.body).normals).toEqual({ status: 'preparing' })
  })

  it('serves the days without normals when the cell could not be prepared', async () => {
    // The call fails, and so does its second try.
    client.archiveDaily.mockRejectedValue(new UpstreamError('unavailable'))
    await get('?lat=50&lon=20').expect(200)
    await preparer.idle()
    const again = await get('?lat=50&lon=20').expect(200)
    const body = climateResponseSchema.parse(again.body)
    expect(body.normals.status).toBe('unavailable')
    expect(body.days[0]!.actual.temperatureMax).toBe(4)
  })

  it('serves NASA POWER normals while the ERA5 cell is prepared', async () => {
    power.daily.mockImplementation((_cell, start, end) =>
      Promise.resolve(dailySeries(start, end).map((day) => ({ ...day, temperatureMax: 6 })))
    )
    const first = await get('?lat=50.06&lon=19.94').expect(200)
    const body = climateResponseSchema.parse(first.body)
    expect(body.normals).toEqual({
      status: 'ready',
      source: 'power',
      period: { from: 1991, to: 2020 },
      cell: { latitude: 50, longitude: 20 },
      pending: true
    })
    expect(body.days[0]!.normal!.temperatureMax.mean).toBe(6)
    expect(first.headers['cache-control']).toBe('no-store')
    expect(power.daily).toHaveBeenCalledWith(
      { latitude: 50, longitude: 20 },
      '1990-12-25',
      '2021-01-07'
    )

    await preparer.idle()
    const ready = climateResponseSchema.parse((await get('?lat=50.06&lon=19.94').expect(200)).body)
    expect(ready.normals).toMatchObject({ status: 'ready', source: 'era5', pending: false })
    // Asked once: the stand-in is kept, as the ERA5 normals are.
    await get('?lat=50.2&lon=20.2').expect(200)
    expect(power.daily).toHaveBeenCalledTimes(1)
  })

  it('keeps a stand-in that will not be replaced today in caches', async () => {
    power.daily.mockImplementation((_cell, start, end) => Promise.resolve(dailySeries(start, end)))
    client.archiveDaily.mockRejectedValue(new UpstreamError('unavailable'))
    await get('?lat=50&lon=20').expect(200)
    await preparer.idle()
    const response = await get('?lat=50&lon=20').expect(200)
    expect(climateResponseSchema.parse(response.body).normals).toMatchObject({
      source: 'power',
      pending: false
    })
    expect(response.headers['cache-control']).toMatch(/^public, max-age=\d+$/)
  })

  it('answers 503 when the normals cannot be read', async () => {
    normals.failRead = new StorageUnavailableError({ code: 'timeout' })
    const response = await get('?lat=50&lon=20').expect(503)
    expect(apiErrorSchema.parse(response.body).error).toBe('source_unavailable')
  })

  it('answers 503 with Retry-After when the budget is used up for the recent days', async () => {
    client.recentDaily.mockRejectedValueOnce(
      new BudgetExhaustedError(new Date(Date.now() + 30_000))
    )
    const response = await get('?lat=50&lon=20').expect(503)
    expect(apiErrorSchema.parse(response.body).error).toBe('budget_exhausted')
    expect(response.headers['retry-after']).toBeDefined()
  })

  it('refuses a point off the globe', async () => {
    await get('?lat=95&lon=20').expect(400)
    await get('?lat=50').expect(400)
  })
})
