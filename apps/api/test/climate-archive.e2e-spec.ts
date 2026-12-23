import { type INestApplication, Logger } from '@nestjs/common'
import {
  type ClimateYear,
  MAP_CITIES,
  apiErrorSchema,
  climateArchiveListSchema,
  climateArchiveSchema
} from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { type App, MemoryStore, MemoryYears, createApiApp, fakeClient } from './api-test-app.js'

const NOW = Date.parse('2026-12-23T12:20:00Z')
const MIELEC = 764849

/** The years `from` to `to`, each 0.02 °C warmer than the last. */
const archive = (from: number, to: number): ClimateYear[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    year: from + i,
    mean: Number((7 + (from + i - 1940) * 0.02).toFixed(2)),
    warmest: { value: 30, date: `${from + i}-07-01` },
    coldest: { value: -15, date: `${from + i}-01-20` },
    wettest: { value: 40, date: `${from + i}-06-10` },
    precipitation: 600
  }))

let app: INestApplication<App>
let years: MemoryYears
beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  years = new MemoryYears()
  ;({ app } = await createApiApp(new MemoryStore(), fakeClient(), { years }))
})
afterEach(async () => {
  await app.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
const get = (path = '') => request(app.getHttpServer()).get(`/api/climate/archive${path}`)

describe('GET /api/climate/archive/:id', () => {
  it('has the years, the trend and the records of a whole archive', async () => {
    // Mielec at 50.29, 21.42 is in the cell of 50.25, 21.5.
    years.cells.set('50.25:21.5', archive(1940, 2025))
    const response = await get(`/${MIELEC}`)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=86400')
    const body = climateArchiveSchema.parse(response.body)
    expect(body).toMatchObject({
      status: 'ready',
      cell: { latitude: 50.25, longitude: 21.5 },
      period: { from: 1940, to: 2025 },
      trend: { perDecade: 0.2 },
      records: { warmest: { value: 30, date: '1940-07-01' }, warmestYear: { year: 2025 } }
    })
    expect(body.status === 'ready' && body.years).toHaveLength(86)
  })

  it('says how far the download is while years are missing', async () => {
    years.cells.set('50.25:21.5', archive(1940, 1964))
    const response = await get(`/${MIELEC}`)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=600')
    expect(response.body).toEqual({ status: 'pending', years: 25, of: 86 })
  })

  it('keeps a city in January, until the night adds the new year', async () => {
    years.cells.set('50.25:21.5', archive(1940, 2025))
    vi.setSystemTime(Date.parse('2027-01-10T00:30:00Z'))
    const response = await get(`/${MIELEC}`).expect(200)
    expect(response.body).toMatchObject({ status: 'ready', period: { to: 2025 } })
  })

  it('knows only the cities of the map', async () => {
    const response = await get('/2643743').expect(404)
    expect(apiErrorSchema.parse(response.body).error).toBe('place_not_found')
    await get('/mielec').expect(400)
  })

  it('is an error without the database', async () => {
    years.fail = new StorageUnavailableError(new Error('down'))
    await get(`/${MIELEC}`).expect(503).expect('Cache-Control', 'no-store')
    await get().expect(503)
  })
})

describe('GET /api/climate/archive', () => {
  it('tells the cities that are ready from those that are not', async () => {
    years.cells.set('50.25:21.5', archive(1940, 2025))
    years.cells.set('52.25:21', archive(1940, 1990))
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=600')
    const { cities } = climateArchiveListSchema.parse(response.body)
    expect(cities.map(({ id }) => id)).toEqual(MAP_CITIES.map(({ id }) => id))
    expect(cities.filter(({ ready }) => ready)).toEqual([{ id: MIELEC, ready: true }])
  })

  it('may be cached for a day once all are', async () => {
    const whole = archive(1940, 2025)
    vi.spyOn(years, 'yearsByCell').mockResolvedValue({
      get: () => whole.map(({ year }) => year)
    } as unknown as Map<string, number[]>)
    await get().expect(200).expect('Cache-Control', 'public, max-age=86400')
  })
})
