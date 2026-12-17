import { describe, expect, it } from 'vitest'
import { forecastQuerySchema, forecastResponseSchema } from './forecast.js'

describe('forecastQuerySchema', () => {
  it('turns query strings into numbers', () => {
    expect(forecastQuerySchema.parse({ lat: '50.06', lon: '19.94' })).toEqual({
      lat: 50.06,
      lon: 19.94
    })
    expect(forecastQuerySchema.parse({ lat: '-90', lon: '180' })).toEqual({ lat: -90, lon: 180 })
  })

  it.each([
    ['empty', { lat: '', lon: '0' }],
    ['not a number', { lat: 'abc', lon: '0' }],
    ['repeated', { lat: ['1', '2'], lon: '0' }],
    ['above 90', { lat: '91', lon: '0' }],
    ['below -180', { lat: '0', lon: '-181' }],
    ['in exponent notation', { lat: '1e1', lon: '0' }],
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
      cloudCover: 100,
      pressure: 1021.4,
      windSpeed: 9.7,
      windDirection: 250,
      isDay: true
    },
    hourly: [
      {
        time: '2026-12-17T11:00',
        temperature: null,
        precipitationProbability: null,
        precipitation: 0,
        weatherCode: 3,
        windSpeed: 9.7
      }
    ],
    daily: [
      {
        date: '2026-12-17',
        weatherCode: 3,
        temperatureMax: 2.4,
        temperatureMin: -1.8,
        precipitationSum: 0,
        precipitationProbabilityMax: null,
        sunrise: '2026-12-17T07:34',
        sunset: '2026-12-17T15:40',
        windSpeedMax: 14.2,
        uvIndexMax: null
      }
    ],
    meta: {
      currentFetchedAt: '2026-12-17T10:02:11.000Z',
      forecastFetchedAt: '2026-12-17T10:02:11.000Z',
      stale: false
    }
  }

  it('accepts missing model values as null', () => {
    expect(forecastResponseSchema.parse(response)).toEqual(response)
  })

  it('rejects a response without meta', () => {
    expect(forecastResponseSchema.safeParse({ ...response, meta: undefined }).success).toBe(false)
  })

  it('rejects a fetch time that is not an ISO timestamp', () => {
    const bad = { ...response, meta: { ...response.meta, currentFetchedAt: 'yesterday' } }
    expect(forecastResponseSchema.safeParse(bad).success).toBe(false)
  })
})
