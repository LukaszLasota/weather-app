import {
  forecastCurrentSchema,
  forecastDaySchema,
  forecastHourSchema,
  forecastLocationSchema,
  placeSchema
} from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { fixture } from '../../test/open-meteo-fixtures.js'
import { mapAir, mapCurrent, mapForecast, mapPlace, mapPlaces } from './mappers.js'

// Just enough of the raw shapes to break a recorded response in one place.
type RawCurrent = { elevation?: number; current?: Record<string, unknown> }
type RawForecast = { hourly: Record<string, unknown[]>; daily?: Record<string, unknown[]> }
type RawSearch = { results: Record<string, unknown>[] }

/** A deep copy of a recorded response. */
function copy<T>(name: Parameters<typeof fixture>[0]): T {
  return structuredClone(fixture(name)) as T
}

describe('mapCurrent', () => {
  it('maps the recorded current conditions', () => {
    const { location, current } = mapCurrent(fixture('current-krakow'), 50.1, 19.9)
    expect(location).toEqual({
      latitude: 50.1,
      longitude: 19.9,
      elevation: 224,
      timezone: 'Europe/Warsaw',
      utcOffsetSeconds: 3600
    })
    expect(current).toEqual({
      time: '2026-12-18T14:00',
      temperature: 1.4,
      apparentTemperature: -2.2,
      humidity: 96,
      precipitation: 0,
      weatherCode: 3,
      pressure: 1013.7,
      windSpeed: 11.2,
      windDirection: 76,
      windGusts: 18.4,
      isDay: true
    })
    forecastLocationSchema.parse(location)
    forecastCurrentSchema.parse(current)
  })

  it('keeps missing values as null', () => {
    const raw = copy<RawCurrent>('current-krakow')
    raw.current!.temperature_2m = null
    raw.current!.is_day = null
    raw.current!.weather_code = 2.5
    delete raw.elevation
    const { location, current } = mapCurrent(raw, 50.1, 19.9)
    expect(current).toMatchObject({ temperature: null, isDay: null, weatherCode: null })
    expect(location.elevation).toBeNull()
  })

  it('rejects a response without current conditions', () => {
    const raw = copy<RawCurrent>('current-krakow')
    delete raw.current
    expect(() => mapCurrent(raw, 50.1, 19.9)).toThrow(ZodError)
  })
})

describe('mapForecast', () => {
  it('maps 48 hours and 16 days with the shared field names', () => {
    const { location, hourly, daily } = mapForecast(fixture('forecast-krakow'), 50.1, 19.9)
    expect(location).toMatchObject({ latitude: 50.1, longitude: 19.9, timezone: 'Europe/Warsaw' })
    expect(hourly).toHaveLength(48)
    expect(daily).toHaveLength(16)
    for (const hour of hourly) forecastHourSchema.parse(hour)
    for (const day of daily) forecastDaySchema.parse(day)
    expect(Object.keys(hourly[0]!).sort()).toEqual(Object.keys(forecastHourSchema.shape).sort())
    expect(Object.keys(daily[0]!).sort()).toEqual(Object.keys(forecastDaySchema.shape).sort())
    expect(hourly[0]).toEqual({
      time: '2026-12-17T17:00',
      temperature: -0.1,
      precipitationProbability: 0,
      precipitation: 0,
      weatherCode: 45,
      windSpeed: 5.4,
      apparentTemperature: -3.0,
      humidity: 100,
      windGusts: 9.4
    })
    expect(daily[0]).toMatchObject({
      date: '2026-12-17',
      weatherCode: 45,
      temperatureMax: 1.5,
      temperatureMin: -2.5,
      windSpeedMax: 9,
      windGustsMax: 19.8
    })
  })

  it('gives each hour what falls and blows in it, which the source has at its end', () => {
    const raw = copy<RawForecast>('forecast-krakow')
    const set = (column: string, first: number, next: number) =>
      raw.hourly[column]!.splice(0, 2, first, next)
    set('precipitation', 9, 0.4)
    set('precipitation_probability', 99, 40)
    set('wind_gusts_10m', 98, 41)
    set('weather_code', 95, 61)
    set('temperature_2m', 1, 2)
    set('wind_speed_10m', 11, 12)
    set('relative_humidity_2m', 81, 82)
    raw.hourly['precipitation']![48] = 1.7
    const { hourly } = mapForecast(raw, 50.1, 19.9)
    expect(hourly[0]).toMatchObject({
      time: '2026-12-17T17:00',
      precipitation: 0.4,
      precipitationProbability: 40,
      windGusts: 41,
      weatherCode: 61,
      temperature: 1,
      windSpeed: 11,
      humidity: 81
    })
    expect(hourly.at(-1)).toMatchObject({ time: '2026-12-19T16:00', precipitation: 1.7 })
  })

  it('keeps values the models lack as null', () => {
    const raw = copy<RawForecast>('forecast-krakow')
    raw.daily!['uv_index_max']![15] = null
    raw.daily!['sunrise']![0] = null
    raw.hourly['precipitation_probability']![48] = null
    raw.hourly['weather_code']![1] = null
    const { hourly, daily } = mapForecast(raw, 50.1, 19.9)
    expect(daily[15]!.uvIndexMax).toBeNull()
    expect(daily[0]!.sunrise).toBeNull()
    expect(hourly[47]!.precipitationProbability).toBeNull()
    expect(hourly[0]!.weatherCode).toBeNull()
    for (const hour of hourly) forecastHourSchema.parse(hour)
    for (const day of daily) forecastDaySchema.parse(day)
  })

  it.each([
    ['an hour less', (raw: RawForecast) => raw.hourly['time']!.pop()],
    ['a short hourly column', (raw: RawForecast) => raw.hourly['temperature_2m']!.pop()],
    ['a short daily column', (raw: RawForecast) => raw.daily!['sunrise']!.pop()],
    ['no daily part', (raw: RawForecast) => delete raw.daily],
    ['a text temperature', (raw: RawForecast) => (raw.hourly['temperature_2m']![3] = '2')]
  ])('rejects a forecast with %s', (_name, breakIt) => {
    const raw = copy<RawForecast>('forecast-krakow')
    breakIt(raw)
    expect(() => mapForecast(raw, 50.1, 19.9)).toThrow(ZodError)
  })
})

describe('mapAir', () => {
  const raw = () => fixture('air-krakow') as { hourly: Record<string, unknown[]> }

  it('gives the 72 hours in UTC, with the values under our names', () => {
    const hours = mapAir(raw(), 72)
    expect(hours).toHaveLength(72)
    const { hourly } = raw()
    expect(hours[0]).toEqual({
      time: `${hourly.time![0] as string}:00.000Z`,
      europeanAqi: hourly.european_aqi![0],
      pm25: hourly.pm2_5![0],
      pm10: hourly.pm10![0],
      no2: hourly.nitrogen_dioxide![0],
      o3: hourly.ozone![0]
    })
  })

  it('takes a value slightly under zero for zero, and keeps a missing one', () => {
    const body = raw()
    body.hourly.pm10![0] = -0.1
    body.hourly.ozone![0] = null
    body.hourly.pm2_5![0] = -999
    expect(mapAir(body, 72)[0]).toMatchObject({ pm10: 0, o3: null, pm25: null })
  })

  it('refuses fewer hours, a short column and local time', () => {
    expect(() => mapAir(raw(), 48)).toThrow()
    const short = raw()
    short.hourly.ozone!.pop()
    expect(() => mapAir(short, 72)).toThrow()
    expect(() => mapAir({ ...raw(), utc_offset_seconds: 3600 }, 72)).toThrow()
  })
})

describe('mapPlaces', () => {
  it('finds Kraków in Poland first for a Polish search', () => {
    const places = mapPlaces(fixture('search-krakow-pl'))
    expect(places).toHaveLength(10)
    expect(places[0]).toEqual({
      id: 3094802,
      name: 'Kraków',
      latitude: 50.06143,
      longitude: 19.93658,
      country: 'Polska',
      countryCode: 'PL',
      admin1: 'Województwo małopolskie',
      admin2: 'Kraków',
      timezone: 'Europe/Warsaw',
      population: 816614
    })
    for (const place of places) placeSchema.parse(place)
  })

  it('turns fields the source leaves out into null', () => {
    const krakowAmSee = mapPlaces(fixture('search-krakow-pl')).find(
      (place) => place.name === 'Krakow' && place.countryCode === 'DE'
    )
    expect(krakowAmSee).toMatchObject({ admin2: null, population: null })
  })

  it('returns an empty list when nothing matches', () => {
    expect(mapPlaces(fixture('search-empty'))).toEqual([])
  })

  it('skips a result that does not fit and keeps the rest', () => {
    const raw = copy<RawSearch>('search-krakow-pl')
    delete raw.results[0]!.latitude
    const places = mapPlaces(raw)
    expect(places).toHaveLength(9)
    expect(places[0]!.countryCode).toBe('US')
  })

  it('accepts null fields and a population that is not a whole number', () => {
    const raw = copy<RawSearch>('search-krakow-pl')
    raw.results[0]!.country = null
    raw.results[0]!.admin1 = null
    raw.results[0]!.population = 1.5
    expect(mapPlaces(raw)[0]).toMatchObject({ country: null, admin1: null, population: null })
  })

  it('rejects a search where no result fits (the source changed its shape)', () => {
    const raw = copy<RawSearch>('search-krakow-pl')
    for (const result of raw.results) result.id = String(result.id)
    expect(() => mapPlaces(raw)).toThrow(ZodError)
  })

  it('rejects a body that is not a geocoding response', () => {
    expect(() => mapPlaces({ results: 'none' })).toThrow(ZodError)
  })
})

describe('mapPlace', () => {
  it('maps the flat place-by-id response', () => {
    const place = mapPlace(fixture('get-place-krakow-pl'))
    expect(place).toEqual({
      id: 3094802,
      name: 'Kraków',
      latitude: 50.06143,
      longitude: 19.93658,
      country: 'Polska',
      countryCode: 'PL',
      admin1: 'Województwo małopolskie',
      admin2: 'Kraków',
      timezone: 'Europe/Warsaw',
      population: 816614
    })
    placeSchema.parse(place)
  })

  it('rejects a body that is not a place', () => {
    expect(() => mapPlace({ error: true, reason: 'Location ID not found.' })).toThrow(ZodError)
  })
})
