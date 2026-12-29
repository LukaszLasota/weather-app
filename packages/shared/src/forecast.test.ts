import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { forecastQuerySchema, forecastResponseSchema } from './forecast.js'
import { FORECAST_DAYS, FORECAST_HOURS } from './limits.js'

describe('forecastQuerySchema', () => {
  it('turns query strings into numbers', () => {
    expect(forecastQuerySchema.parse({ lat: '50.06', lon: '19.94' })).toEqual({
      lat: 50.06,
      lon: 19.94
    })
    expect(forecastQuerySchema.parse({ lat: '-90', lon: '180' })).toEqual({ lat: -90, lon: 180 })
    expect(forecastQuerySchema.parse({ lat: ' 50 ', lon: '19\n' })).toEqual({ lat: 50, lon: 19 })
  })

  it('turns -0 into 0', () => {
    expect(Object.is(forecastQuerySchema.parse({ lat: '-0', lon: '0' }).lat, 0)).toBe(true)
  })

  it.each([
    ['empty', { lat: '', lon: '0' }],
    ['not a number', { lat: 'abc', lon: '0' }],
    ['repeated', { lat: ['1', '2'], lon: '0' }],
    ['above 90', { lat: '91', lon: '0' }],
    ['below -180', { lat: '0', lon: '-181' }],
    ['in exponent notation', { lat: '1e1', lon: '0' }],
    ['without digits after the point', { lat: '50.', lon: '0' }],
    ['an object (?lat[a]=1)', { lat: { a: '1' }, lon: '0' }],
    ['over 32 characters', { lat: '0.' + '1'.repeat(40), lon: '0' }],
    ['missing', { lat: '50' }]
  ])('rejects coordinates that are %s', (_name, query) => {
    expect(forecastQuerySchema.safeParse(query).success).toBe(false)
  })
})

describe('forecastResponseSchema', () => {
  const response = {
    location: {
      latitude: 50.1,
      longitude: 19.9,
      elevation: 219,
      timezone: 'Europe/Warsaw',
      utcOffsetSeconds: 3600
    },
    current: {
      time: '2026-12-17T11:00',
      temperature: 1.5,
      apparentTemperature: -2.1,
      humidity: 86,
      precipitation: 0,
      weatherCode: 3,
      windGusts: 18,
      pressure: 1021.4,
      windSpeed: 9.7,
      windDirection: 250,
      isDay: true
    },
    hourly: Array.from({ length: FORECAST_HOURS }, () => ({
      time: '2026-12-17T11:00',
      temperature: null,
      precipitationProbability: null,
      precipitation: 0,
      weatherCode: 3,
      windSpeed: 9.7,
      apparentTemperature: -2.1,
      humidity: 86,
      windGusts: 18
    })),
    daily: Array.from({ length: FORECAST_DAYS }, () => ({
      date: '2026-12-17',
      weatherCode: 3,
      temperatureMax: 2.4,
      temperatureMin: -1.8,
      precipitationSum: 0,
      precipitationProbabilityMax: null,
      sunrise: '2026-12-17T07:34',
      sunset: '2026-12-17T15:40',
      windSpeedMax: 14.2,
      windGustsMax: 38.5,
      uvIndexMax: null
    })),
    meta: {
      currentFetchedAt: '2026-12-17T10:02:11.000Z',
      forecastFetchedAt: '2026-12-17T10:02:11.000Z',
      stale: false
    }
  }

  it('accepts missing model values as null', () => {
    expect(forecastResponseSchema.parse(response)).toEqual(response)
  })

  it.each([
    ['no hours', { hourly: [] }],
    ['47 hours', { hourly: response.hourly.slice(1) }],
    ['15 days', { daily: response.daily.slice(1) }],
    ['49 hours', { hourly: [...response.hourly, response.hourly[0]] }],
    ['17 days', { daily: [...response.daily, response.daily[0]] }]
  ])('rejects a forecast with %s', (_name, change) => {
    expect(forecastResponseSchema.safeParse({ ...response, ...change }).success).toBe(false)
  })

  it('rejects current conditions without wind gusts (an entry from before they were added)', () => {
    const old: Record<string, unknown> = { ...response.current }
    delete old.windGusts
    expect(forecastResponseSchema.safeParse({ ...response, current: old }).success).toBe(false)
  })

  it('takes a day without wind gusts for one that does not know them', () => {
    const days = response.daily.map((day) => {
      const old: Record<string, unknown> = { ...day }
      delete old.windGustsMax
      return old
    })
    const { daily } = forecastResponseSchema.parse({ ...response, daily: days })
    expect(daily[0]).toEqual({ ...response.daily[0], windGustsMax: null })
  })

  it('takes an hour without the values added for the planner for one that does not know them', () => {
    const hours = response.hourly.map((hour) => {
      const old: Record<string, unknown> = { ...hour }
      delete old.apparentTemperature
      delete old.humidity
      delete old.windGusts
      return old
    })
    const { hourly } = forecastResponseSchema.parse({ ...response, hourly: hours })
    expect(hourly[0]).toEqual({
      ...response.hourly[0],
      apparentTemperature: null,
      humidity: null,
      windGusts: null
    })
  })

  it('rejects a response without meta', () => {
    expect(forecastResponseSchema.safeParse({ ...response, meta: undefined }).success).toBe(false)
  })

  it('rejects a fetch time that is not an ISO timestamp', () => {
    const bad = { ...response, meta: { ...response.meta, currentFetchedAt: 'yesterday' } }
    expect(forecastResponseSchema.safeParse(bad).success).toBe(false)
  })
})

describe('OpenAPI export', () => {
  it('turns the query and response schemas into OpenAPI 3.0 JSON Schema', () => {
    const query = z.toJSONSchema(forecastQuerySchema, { target: 'openapi-3.0', io: 'input' })
    expect(query.properties?.lat).toMatchObject({ type: 'string' })
    const body = z.toJSONSchema(forecastResponseSchema, { target: 'openapi-3.0' })
    expect(body.properties?.daily).toMatchObject({ type: 'array' })
  })
})
