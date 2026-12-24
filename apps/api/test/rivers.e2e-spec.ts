import { Logger, type INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  nearestGaugeResponseSchema,
  riversResponseSchema
} from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { HOURLY_TASKS, type HourlyTask } from '../src/collector/hourly-collector.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { SourceError } from '../src/http/source-error.js'
import type { MeasuredGauge } from '../src/imgw/gauges.js'
import {
  MEASUREMENT_MAX_AGE_MS,
  READINGS_KEPT_MS,
  RIVERS_POLICY,
  RiversService
} from '../src/rivers/rivers.service.js'
import {
  type App,
  MemoryReadings,
  MemoryStore,
  createApiApp,
  fakeClient,
  fakeImgw
} from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let imgw: ReturnType<typeof fakeImgw>
let readings: MemoryReadings

const NOW = Date.parse('2026-12-23T12:00:00Z')
const HOUR = 3_600_000
const ago = (hours: number) => new Date(NOW - hours * HOUR)
const mielec = (change: Partial<MeasuredGauge> = {}): MeasuredGauge => ({
  id: '150210120',
  name: 'Mielec 2',
  river: 'Wisłoka',
  latitude: 50.2903,
  longitude: 21.4075,
  warningLevel: 480,
  alarmLevel: 650,
  measured: { level: 232, at: ago(0.25) },
  ...change
})
const down = () => Promise.reject(new SourceError('IMGW', 'unavailable'))

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  imgw = fakeImgw()
  imgw.gauges.mockResolvedValue([mielec()])
  readings = new MemoryReadings()
  ;({ app, fetcher } = await createApiApp(new MemoryStore(), fakeClient(), { imgw, readings }))
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const get = (path = '/api/rivers') => request(app.getHttpServer()).get(path)
const read = async () => riversResponseSchema.parse((await get().expect(200)).body)
const reading = async () => (await read()).gauges[0]!.reading
const nearest = async (lat = 50.287, lon = 21.424) =>
  nearestGaugeResponseSchema.parse(
    (await get(`/api/rivers/nearest?lat=${lat}&lon=${lon}`).expect(200)).body
  ).gauge

describe('GET /api/rivers', () => {
  it('serves the gauges, fetched once, for ten minutes', async () => {
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=600')
    const { measured, ...gauge } = mielec()
    expect(riversResponseSchema.parse(response.body)).toEqual({
      fetchedAt: ago(0).toISOString(),
      stale: false,
      gauges: [
        {
          ...gauge,
          voivodeship: '18',
          reading: {
            level: 232,
            measuredAt: measured!.at.toISOString(),
            state: 'normal',
            change24h: null
          }
        }
      ]
    })
    await get().expect(200)
    expect(imgw.gauges).toHaveBeenCalledTimes(1)
  })

  it('puts a gauge in no voivodeship when it stands abroad', async () => {
    imgw.gauges.mockResolvedValue([mielec(), mielec({ id: '2', latitude: 49.6, longitude: 18.3 })])
    expect((await read()).gauges.map((gauge) => gauge.voivodeship)).toEqual(['18', null])
  })

  it('compares the level with the gauge’s own two', async () => {
    const levels = [479, 480, 649, 650]
    imgw.gauges.mockResolvedValue(
      levels.map((level) => mielec({ id: String(level), measured: { level, at: ago(0) } }))
    )
    const states = (await read()).gauges.map((gauge) => gauge.reading!.state)
    expect(states).toEqual(['normal', 'warning', 'warning', 'alarm'])
  })

  it('takes a measurement older than three hours for none', async () => {
    imgw.gauges.mockResolvedValue([
      mielec({ measured: { level: 232, at: new Date(NOW - MEASUREMENT_MAX_AGE_MS) } }),
      mielec({ id: '2', measured: { level: 232, at: new Date(NOW - MEASUREMENT_MAX_AGE_MS - 1) } }),
      mielec({ id: '3', measured: null })
    ])
    const current = (await read()).gauges.map((gauge) => gauge.reading !== null)
    expect(current).toEqual([true, false, false])
  })

  it('takes a measurement from the future for none, but for a few minutes of clock', async () => {
    imgw.gauges.mockResolvedValue([
      mielec({ measured: { level: 232, at: ago(-0.2) } }),
      mielec({ id: '1', measured: { level: 232, at: ago(-1) } })
    ])
    expect((await read()).gauges.map(({ reading }) => reading?.level ?? null)).toEqual([232, null])
  })

  it('may be cached only until its oldest measurement is too old', async () => {
    imgw.gauges.mockResolvedValue([
      mielec(),
      mielec({
        id: '1',
        latitude: 54,
        measured: { level: 300, at: new Date(NOW - 3 * HOUR + 90_000) }
      })
    ])
    await get().expect(200).expect('Cache-Control', 'public, max-age=90')
    // The nearest has one of its own, which holds longer.
    await get('/api/rivers/nearest?lat=50.287&lon=21.424')
      .expect(200)
      .expect('Cache-Control', 'public, max-age=600')
  })

  it('serves older measurements as stale while the source is down, for three hours at most', async () => {
    imgw.gauges.mockResolvedValueOnce([mielec()]).mockImplementation(down)
    await read()
    vi.setSystemTime(NOW + RIVERS_POLICY.freshMs)
    await get().expect(200).expect('Cache-Control', 'no-cache')
    vi.setSystemTime(NOW + 2 * HOUR)
    expect(await read()).toMatchObject({ stale: true, fetchedAt: ago(0).toISOString() })
    vi.setSystemTime(NOW + RIVERS_POLICY.freshMs + RIVERS_POLICY.staleMs)
    const response = await get().expect(503).expect('Cache-Control', 'no-store')
    expect(apiErrorSchema.parse(response.body).error).toBe('source_unavailable')
  })
})

describe('change24h', () => {
  const store = (...past: [hours: number, level: number, gaugeId?: string][]) =>
    readings.save(
      past.map(([hours, level, gaugeId = '150210120']) => ({
        gaugeId,
        // From the measurement, which is 15 minutes old.
        measuredAt: ago(hours + 0.25),
        level
      }))
    )

  it('compares with the reading closest to a day before the measurement', async () => {
    await store([1, 230], [23, 215], [24.5, 220], [26, 200], [24, 999, 'other'])
    expect(await reading()).toMatchObject({ level: 232, change24h: 12 })
  })

  it('gives a fall as negative and no change as zero', async () => {
    imgw.gauges.mockResolvedValue([mielec(), mielec({ id: '2' })])
    await store([24, 250], [24, 232, '2'])
    const changes = (await read()).gauges.map((gauge) => gauge.reading!.change24h)
    expect(changes).toEqual([-18, 0])
  })

  it('is null without a reading of 20 to 28 hours before', async () => {
    await store([19.9, 200], [28.1, 200])
    expect((await reading())!.change24h).toBeNull()
  })

  it('takes one at either end of that time, also for a measurement almost three hours old', async () => {
    imgw.gauges.mockResolvedValue([
      mielec(),
      mielec({ id: '2' }),
      mielec({ id: '3', measured: { level: 232, at: ago(2.9) } })
    ])
    await store([20, 200], [28, 200, '2'], [28 + 2.6, 200, '3'])
    const changes = (await read()).gauges.map((gauge) => gauge.reading!.change24h)
    expect(changes).toEqual([32, 32, 32])
  })

  it('serves the levels without the changes, for a minute, when the database is down', async () => {
    readings.fail = new StorageUnavailableError(new Error('down'))
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=60')
    expect(riversResponseSchema.parse(response.body).gauges[0]!.reading).toMatchObject({
      level: 232,
      change24h: null
    })
  })
})

describe('GET /api/rivers/nearest', () => {
  it('gives the nearest gauge with its distance', async () => {
    imgw.gauges.mockResolvedValue([mielec({ id: 'far', latitude: 50.4 }), mielec()])
    expect(await nearest()).toMatchObject({ id: '150210120', distanceKm: 1.2 })
  })

  it('prefers one with a measurement to a silent one that is nearer', async () => {
    const silent = mielec({ id: 'silent', measured: null })
    imgw.gauges.mockResolvedValue([silent, mielec({ id: 'far', latitude: 50.4 })])
    expect((await nearest())!.id).toBe('far')
    vi.setSystemTime(NOW + RIVERS_POLICY.freshMs)
    imgw.gauges.mockResolvedValue([silent])
    expect(await nearest()).toMatchObject({ id: 'silent', reading: null })
  })

  it('has none farther than 20 km', async () => {
    expect(await nearest(50.2903 + 0.179, 21.4075)).not.toBeNull()
    expect(await nearest(50.2903 + 0.181, 21.4075)).toBeNull()
  })

  it('rejects a point it cannot read', async () => {
    for (const query of ['', '?lat=50', '?lat=91&lon=0'])
      await get(`/api/rivers/nearest${query}`).expect(400).expect('Cache-Control', 'no-store')
  })
})

describe('RiversService.collect', () => {
  it('is one of the tasks done every hour', async () => {
    const tasks = app.get<HourlyTask[]>(HOURLY_TASKS)
    await tasks.find(({ name }) => name === 'river levels')?.run()
    expect(readings.rows).toEqual([{ gaugeId: '150210120', measuredAt: ago(0.25), level: 232 }])
  })

  it('stores what the gauges show and drops what is too old', async () => {
    imgw.gauges.mockResolvedValue([
      mielec(),
      mielec({ id: 'silent', measured: null }),
      mielec({ id: 'future', measured: { level: 1, at: ago(-1) } }),
      mielec({ id: 'old', measured: { level: 1, at: new Date(NOW - READINGS_KEPT_MS) } })
    ])
    await readings.save([
      { gaugeId: 'x', measuredAt: new Date(NOW - READINGS_KEPT_MS - 1), level: 1 },
      { gaugeId: 'x', measuredAt: new Date(NOW - READINGS_KEPT_MS), level: 2 }
    ])
    await app.get(RiversService).collect()
    expect(readings.rows).toEqual([
      { gaugeId: 'x', measuredAt: new Date(NOW - READINGS_KEPT_MS), level: 2 },
      { gaugeId: '150210120', measuredAt: ago(0.25), level: 232 }
    ])
  })

  it('fails when the source or the database does, for the collector to try again', async () => {
    readings.fail = new StorageUnavailableError(new Error('down'))
    await expect(app.get(RiversService).collect()).rejects.toThrow(StorageUnavailableError)
    imgw.gauges.mockImplementation(down)
    vi.setSystemTime(NOW + RIVERS_POLICY.freshMs)
    // The measurements are the ones already stored.
    await expect(app.get(RiversService).collect()).rejects.toThrow('IMGW')
  })
})
