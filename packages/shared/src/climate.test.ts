import { describe, expect, it } from 'vitest'
import {
  type ClimateDay,
  type ClimateNormal,
  climateQuerySchema,
  climateResponseSchema
} from './climate.js'

const normal: ClimateNormal = {
  temperatureMax: { mean: 2.1, p10: -3.4, p90: 7.2, record: 13.9, recordYear: 2014 },
  temperatureMin: { mean: -3.2, p10: -10.1, p90: 1.4, record: -21.4, recordYear: 1969 },
  temperatureMean: { mean: -0.6, p10: -6.5, p90: 4.0 },
  precipitation: { mean: 1.4, p90: 4.2, wetShare: 0.34, record: 18.2, recordYear: 1981 },
  snowfall: { mean: 0.8, record: 12.6, recordYear: 2010 }
}

const day = (date: string, withNormal = true): ClimateDay => ({
  date,
  forecast: false,
  actual: {
    temperatureMax: 4.1,
    temperatureMin: null,
    temperatureMean: 1.0,
    precipitation: 0,
    snowfall: 0
  },
  normal: withNormal ? normal : null
})

const response = (normals: unknown, days = 38) => ({
  location: { latitude: 50.1, longitude: 19.9, timezone: 'Europe/Warsaw', utcOffsetSeconds: 3600 },
  normals,
  days: Array.from({ length: days }, (_, i) =>
    day(`2026-12-${String((i % 28) + 1).padStart(2, '0')}`)
  ),
  meta: { recentFetchedAt: '2026-12-20T10:00:00.000Z', stale: false }
})

describe('climateQuerySchema', () => {
  it('turns query strings into numbers and rejects points off the globe', () => {
    expect(climateQuerySchema.parse({ lat: '50.06', lon: '19.94' })).toEqual({
      lat: 50.06,
      lon: 19.94
    })
    expect(climateQuerySchema.safeParse({ lat: '91', lon: '0' }).success).toBe(false)
    expect(climateQuerySchema.safeParse({ lat: '0' }).success).toBe(false)
  })
})

describe('climateResponseSchema', () => {
  it('takes each state of the normals', () => {
    const ready = {
      status: 'ready',
      source: 'era5',
      period: { from: 1991, to: 2020 },
      cell: { latitude: 50, longitude: 20 },
      pending: false
    }
    expect(climateResponseSchema.safeParse(response(ready)).success).toBe(true)
    const standIn = {
      ...ready,
      source: 'power',
      cell: { latitude: 50, longitude: 20 },
      pending: true
    }
    expect(climateResponseSchema.safeParse(response(standIn)).success).toBe(true)
    expect(climateResponseSchema.safeParse(response({ status: 'preparing' })).success).toBe(true)
    expect(
      climateResponseSchema.safeParse(
        response({ status: 'unavailable', retryAt: '2026-12-21T00:00:00.000Z' })
      ).success
    ).toBe(true)
  })

  it('refuses an unknown state, a source it does not know, or another number of days', () => {
    expect(climateResponseSchema.safeParse(response({ status: 'later' })).success).toBe(false)
    expect(
      climateResponseSchema.safeParse(
        response({ status: 'ready', source: 'other', period: { from: 1991, to: 2020 }, cell: {} })
      ).success
    ).toBe(false)
    expect(climateResponseSchema.safeParse(response({ status: 'preparing' }, 37)).success).toBe(
      false
    )
  })
})
