import { describe, expect, it, vi } from 'vitest'
import type { CachedFetcher } from '../cache/cached-fetcher.js'
import type { NewPlacesQuota } from '../http/new-places-quota.js'
import type { OpenMeteoClient } from '../open-meteo/open-meteo.client.js'
import type { ClimateNormalsStore } from './climate-normals.store.js'
import type { ClimatePreparer } from './climate-preparer.js'
import type { PowerNormals } from './power-normals.js'
import { ClimateService, datesAround, localDate } from './climate.service.js'

const WARSAW = 3600

/** The 38 recent days around `today`, as fetched on that local day. */
function recent(today: string, fetchedAt: Date) {
  const dates = datesAround(today)
  return {
    value: {
      location: {
        latitude: 50.1,
        longitude: 19.9,
        elevation: 219,
        timezone: 'Europe/Warsaw',
        utcOffsetSeconds: WARSAW
      },
      days: dates.map((date) => ({
        date,
        temperatureMax: 1,
        temperatureMin: 0,
        temperatureMean: 0.5,
        precipitation: 0,
        snowfall: 0
      }))
    },
    fetchedAt,
    freshUntil: new Date(fetchedAt.getTime() + 3_600_000),
    stale: false,
    outcome: 'hit' as const
  }
}

function service(entry: ReturnType<typeof recent>, now: string, withNormals = true) {
  const fetcher = { get: vi.fn(() => Promise.resolve(entry)) }
  const store = {
    read: vi.fn(() => Promise.resolve(withNormals ? new Map([['x', {}]]) : null))
  }
  const preparer = { request: vi.fn(() => ({ status: 'preparing' })) }
  return new ClimateService(
    fetcher as unknown as CachedFetcher,
    {} as OpenMeteoClient,
    {} as NewPlacesQuota,
    store as unknown as ClimateNormalsStore,
    preparer as unknown as ClimatePreparer,
    { normals: () => Promise.resolve(null) } as unknown as PowerNormals,
    () => Date.parse(now)
  )
}

describe('localDate and datesAround', () => {
  it('give the local day and the 38 days around it', () => {
    expect(localDate(new Date('2026-12-20T23:30:00.000Z'), WARSAW)).toBe('2026-12-21')
    expect(localDate(new Date('2026-12-20T23:30:00.000Z'), -5 * 3600)).toBe('2026-12-20')
    const dates = datesAround('2027-01-03')
    expect(dates).toHaveLength(38)
    expect(dates[0]).toBe('2026-12-04')
    expect(dates[30]).toBe('2027-01-03')
    expect(dates.at(-1)).toBe('2027-01-10')
  })
})

describe('ClimateService', () => {
  it('lets caches keep the answer until local midnight at most', async () => {
    // 23:40 in Warsaw: 20 minutes to midnight, the data fresh for an hour.
    const fetchedAt = new Date('2026-12-20T22:40:00.000Z')
    const result = await service(
      recent('2026-12-20', fetchedAt),
      '2026-12-20T22:40:00.000Z'
    ).climate(50.06, 19.94)
    expect(result.cacheControl).toBe('public, max-age=1200')
    expect(result.body.days.map((day) => day.forecast).indexOf(true)).toBe(30)
  })

  it('after midnight, keeps calling yesterday a forecast in data fetched yesterday', async () => {
    const fetchedAt = new Date('2026-12-20T22:30:00.000Z')
    // 00:10 on 21 December in Warsaw.
    const result = await service(
      recent('2026-12-20', fetchedAt),
      '2026-12-20T23:10:00.000Z'
    ).climate(50.06, 19.94)
    const { days } = result.body
    expect(days[30]!.date).toBe('2026-12-21')
    // 20 December, now the day before, was fetched as today: a forecast.
    expect(days[29]).toMatchObject({ date: '2026-12-20', forecast: true })
    expect(days[28]!.forecast).toBe(false)
    // The last day is past the data: no values.
    expect(days.at(-1)!.actual.temperatureMax).toBeNull()
  })

  it('does not let caches keep an answer without normals', async () => {
    const fetchedAt = new Date('2026-12-20T10:00:00.000Z')
    const result = await service(
      recent('2026-12-20', fetchedAt),
      '2026-12-20T10:00:00.000Z',
      false
    ).climate(50.06, 19.94)
    expect(result.cacheControl).toBe('no-store')
    expect(result.body.normals).toEqual({ status: 'preparing' })
  })
})
