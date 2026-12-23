import { Logger, type INestApplication } from '@nestjs/common'
import { airResponseSchema, airStationsResponseSchema, apiErrorSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AirStationsService,
  CALLS_AT_A_TIME,
  INDEX_MAX_AGE_MS,
  MAX_FAILED_CALLS,
  STATIONS_POLICY
} from '../src/air/air-stations.service.js'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import type { GiosStation } from '../src/gios/gios.client.js'
import { NEW_PLACES_LIMITS } from '../src/http/new-places-quota.js'
import { SourceError } from '../src/http/source-error.js'
import { type App, MemoryStore, createApiApp, fakeClient, fakeGios } from './api-test-app.js'

const NOW = Date.parse('2026-12-23T12:20:00Z')
const HOUR = 3_600_000
const krasinskiego: GiosStation = {
  id: 400,
  name: 'Kraków, Aleja Krasińskiego',
  latitude: 50.0577,
  longitude: 19.9262,
  voivodeship: '12'
}
const bujaka: GiosStation = {
  ...krasinskiego,
  id: 401,
  name: 'Kraków, ul. Bujaka',
  latitude: 50.0106,
  longitude: 19.9491
}
const reading = (index: number) => ({ index, measuredAt: '2026-12-23T11:00:00.000Z' })
const down = () => Promise.reject(new SourceError('GIOŚ', 'unavailable'))

let app: INestApplication<App>
let fetcher: CachedFetcher
let store: MemoryStore
let client: ReturnType<typeof fakeClient>
let gios: ReturnType<typeof fakeGios>

async function start() {
  ;({ app, fetcher } = await createApiApp(store, client, { gios }))
}
beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  store = new MemoryStore()
  client = fakeClient()
  gios = fakeGios()
  gios.stations.mockResolvedValue([bujaka, krasinskiego])
  gios.index.mockImplementation((id) => Promise.resolve(reading(id === 400 ? 2 : 0)))
  await start()
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const collect = () => app.get(AirStationsService).collect()
const get = (path = '/api/air?lat=50.061&lon=19.937') => request(app.getHttpServer()).get(path)
const air = async (path?: string) => airResponseSchema.parse((await get(path).expect(200)).body)
const stations = () => get('/api/air/stations')

describe('GET /api/air', () => {
  it('gives the model for this hour and the nearest station, until the next hour', async () => {
    await collect()
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=2400')
    expect(airResponseSchema.parse(response.body)).toEqual({
      model: {
        time: '2026-12-23T12:00:00.000Z',
        europeanAqi: 20,
        pm25: 8.1,
        pm10: 12.4,
        no2: 10,
        o3: 41
      },
      station: { ...krasinskiego, reading: reading(2), distanceKm: 0.9 }
    })
    expect(client.airQuality).toHaveBeenCalledWith(50.1, 19.9)
  })

  it('reads later hours from the same entry, also while it refreshes', async () => {
    await air()
    vi.setSystemTime(NOW + 3 * HOUR)
    expect((await air()).model).toMatchObject({ time: '2026-12-23T15:00:00.000Z', europeanAqi: 23 })
    expect(client.airQuality).toHaveBeenCalledTimes(1)
    client.airQuality.mockImplementation(() =>
      Promise.reject(new SourceError('Open-Meteo', 'unavailable'))
    )
    vi.setSystemTime(NOW + 41 * HOUR)
    const response = await get().expect(200).expect('Cache-Control', 'no-cache')
    expect(airResponseSchema.parse(response.body).model).toMatchObject({ europeanAqi: 61 })
  })

  it('skips a station without an index for one that has it, within 10 km', async () => {
    gios.index.mockImplementation((id) => Promise.resolve(id === 400 ? null : reading(1)))
    await collect()
    expect((await air()).station).toMatchObject({ id: 401, distanceKm: 5.7 })
    expect((await air('/api/air?lat=50.2&lon=19.94')).station).toBeNull()
  })

  it('gives the model without the stations, for a minute only', async () => {
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=60')
    expect(airResponseSchema.parse(response.body)).toMatchObject({ station: null })
    expect(airResponseSchema.parse(response.body).model).not.toBeNull()
  })

  it('gives the station without the model, and an error without either', async () => {
    client.airQuality.mockImplementation(() =>
      Promise.reject(new BudgetExhaustedError(new Date(NOW + HOUR)))
    )
    const failed = await get().expect(503).expect('Cache-Control', 'no-store')
    expect(apiErrorSchema.parse(failed.body).error).toBe('budget_exhausted')
    await collect()
    const { model, station } = await air()
    expect(model).toBeNull()
    expect(station?.id).toBe(400)
    // With no station near, there is nothing to show.
    await get('/api/air?lat=52&lon=13').expect(503)
  })

  it('does not hide a bug behind a partial answer', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    await collect()
    client.airQuality.mockImplementation(() => Promise.reject(new TypeError('bug')))
    await get().expect(500)
  })

  it('has a quota of new places apart from the forecast', async () => {
    for (let i = 0; i < NEW_PLACES_LIMITS.minute; i++) await air(`/api/air?lat=${i}&lon=0`)
    await get('/api/air?lat=40&lon=0').expect(429)
    await get('/api/forecast?lat=40&lon=0').expect(200)
  })

  it('refuses a query it cannot read', async () => {
    for (const query of ['', '?lat=50', '?lat=91&lon=0', '?lat=x&lon=0'])
      await get(`/api/air${query}`).expect(400)
  })
})

describe('GET /api/air/stations', () => {
  it('gives every station of the last collection', async () => {
    await collect()
    const response = await stations().expect(200).expect('Cache-Control', 'public, max-age=4200')
    expect(airStationsResponseSchema.parse(response.body)).toEqual({
      fetchedAt: '2026-12-23T12:20:00.000Z',
      stale: false,
      stations: [
        { ...krasinskiego, reading: reading(2) },
        { ...bujaka, reading: reading(0) }
      ]
    })
  })

  it('has the collection after a restart, from the database', async () => {
    await collect()
    await app.close()
    await start()
    gios.index.mockClear()
    await stations().expect(200)
    expect(gios.index).not.toHaveBeenCalled()
  })

  it('drops an index once it is old, and the collection some hours later', async () => {
    await collect()
    vi.setSystemTime(Date.parse(reading(0).measuredAt) + INDEX_MAX_AGE_MS + 1)
    const response = await stations().expect(200).expect('Cache-Control', 'no-cache')
    const body = airStationsResponseSchema.parse(response.body)
    expect(body.stale).toBe(true)
    expect(body.stations.map((station) => station.reading)).toEqual([null, null])
    vi.setSystemTime(NOW + STATIONS_POLICY.freshMs + STATIONS_POLICY.staleMs)
    await stations().expect(503)
  })

  it('is an error before the first collection, and without the database', async () => {
    const response = await stations().expect(503).expect('Cache-Control', 'no-store')
    expect(apiErrorSchema.parse(response.body).error).toBe('source_unavailable')
    store.failGet = new StorageUnavailableError('down')
    await stations().expect(503)
    // The model needs the database too.
    await get().expect(503)
  })
})

describe('AirStationsService.collect', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ ...bujaka, id: i + 1 }))

  it('asks a few stations at a time, and for the list once a day', async () => {
    gios.stations.mockResolvedValue(many)
    let running = 0
    let most = 0
    gios.index.mockImplementation(async () => {
      most = Math.max(most, ++running)
      await new Promise((resolve) => setImmediate(resolve))
      running--
      return reading(1)
    })
    await collect()
    await collect()
    expect(most).toBe(CALLS_AT_A_TIME)
    expect(gios.index).toHaveBeenCalledTimes(2 * many.length)
    expect(gios.stations).toHaveBeenCalledTimes(1)
  })

  it('keeps the last index of a station that did not answer', async () => {
    await collect()
    gios.index.mockImplementation((id) => (id === 400 ? down() : Promise.resolve(reading(4))))
    await collect()
    const body = airStationsResponseSchema.parse((await stations().expect(200)).body)
    expect(body.stations.map((station) => station.reading?.index)).toEqual([2, 4])
  })

  it('gives up when many do not answer, and keeps the last collection', async () => {
    gios.stations.mockResolvedValue(many)
    await collect()
    vi.setSystemTime(NOW + HOUR)
    gios.index.mockClear()
    gios.index.mockImplementation(down)
    await expect(collect()).rejects.toThrow('GIOŚ')
    await new Promise((resolve) => setImmediate(resolve))
    expect(gios.index.mock.calls.length).toBeLessThanOrEqual(MAX_FAILED_CALLS + CALLS_AT_A_TIME)
    const body = airStationsResponseSchema.parse((await stations().expect(200)).body)
    expect(body.fetchedAt).toBe('2026-12-23T12:20:00.000Z')
    expect(body.stations.every((station) => station.reading?.index === 0)).toBe(true)
  })

  it('serves what it collected when the database does not take it', async () => {
    vi.spyOn(store, 'set').mockRejectedValue(new StorageUnavailableError('down'))
    await collect()
    await stations().expect(200)
  })
})
