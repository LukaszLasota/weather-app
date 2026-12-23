import { describe, expect, it } from 'vitest'
import { MAP_START, mapCity, mapFixture } from '../../test/map-fixture'
import {
  cityValues,
  isMapCities,
  mapTimes,
  markersWithRoom,
  parseMapHour,
  parseMapPoint,
  temperatureBand
} from './map'

const HOUR_MS = 3_600_000

describe('isMapCities', () => {
  it('accepts an answer of the API, also with a city missing', () => {
    expect(isMapCities(mapFixture())).toBe(true)
  })

  it.each([
    ['nothing', null],
    ['an error page', '<!doctype html>'],
    ['no meta', { cities: [] }],
    [
      'a city without a position',
      { ...mapFixture(), cities: [{ id: 1, name: 'X', forecast: null }] }
    ],
    [
      'a temperature as text',
      mapFixture((body) => {
        body.cities[0]!.forecast!.hourly[3]!.temperature = '4' as never
      })
    ]
  ])('refuses %s', (_, body) => {
    expect(isMapCities(body)).toBe(false)
  })
})

describe('mapTimes', () => {
  it('starts at the current hour, in the local time of the cities', () => {
    const times = mapTimes(mapFixture().cities, MAP_START + 25 * 60_000)
    expect(times).toHaveLength(48)
    expect(times[0]).toEqual({ at: MAP_START, local: '2026-12-23T15:00' })
    expect(times.at(-1)!.local).toBe('2026-12-25T14:00')
  })

  it('has fewer hours when the data is older', () => {
    const times = mapTimes(mapFixture().cities, MAP_START + 3 * HOUR_MS)
    expect(times).toHaveLength(45)
    expect(times[0]!.local).toBe('2026-12-23T18:00')
  })

  it('shows Polish clocks when they change within the 48 hours', () => {
    // Fetched in summer time, whose offset holds for the whole list.
    const start = Date.parse('2026-10-24T23:00Z')
    const city = mapCity(1, 'A', 50, 20, 0, start)
    const times = mapTimes([city], start)
    expect(times.slice(0, 4).map(({ local }) => local)).toEqual([
      '2026-10-25T01:00',
      '2026-10-25T02:00',
      '2026-10-25T02:00',
      '2026-10-25T03:00'
    ])
  })

  it('ends with the city whose list ends last', () => {
    const cities = [
      mapCity(1, 'A', 50, 20, 0, MAP_START - 5 * HOUR_MS),
      mapCity(2, 'B', 51, 20, 0, MAP_START - HOUR_MS)
    ]
    expect(mapTimes(cities, MAP_START)).toHaveLength(47)
  })

  it('is empty without data, or when all of it is past', () => {
    expect(mapTimes([], MAP_START)).toEqual([])
    const missing = mapFixture().cities.slice(2)
    expect(mapTimes(missing, MAP_START)).toEqual([])
    expect(mapTimes(mapFixture().cities, MAP_START + 48 * HOUR_MS)).toEqual([])
  })
})

describe('cityValues', () => {
  it('gives every city its value at the hour, null for the missing one', () => {
    const { cities } = mapFixture()
    const values = cityValues(cities, MAP_START + HOUR_MS)
    expect(values.map((c) => c.hour?.temperature)).toEqual([-1.1, 2.9, undefined])
    expect(values[2]).toMatchObject({ name: 'Toruń', hour: null })
  })

  it('matches the same instant in lists with another start or offset', () => {
    // The night the clocks go back: one city was fetched before, one after.
    const night = Date.parse('2026-10-25T00:00:00Z')
    const before = mapCity(1, 'A', 50, 20, 10, night, 7200)
    const after = mapCity(2, 'B', 51, 20, 20, night + 2 * HOUR_MS, 3600)
    const values = cityValues([before, after], night + 3 * HOUR_MS)
    expect(before.forecast!.hourly[3]!.time).toBe('2026-10-25T05:00')
    expect(after.forecast!.hourly[1]!.time).toBe('2026-10-25T04:00')
    expect(values.map((c) => c.hour!.temperature)).toEqual([11.5, 20.5])
  })

  it('has no value for an hour outside a list', () => {
    const values = cityValues(mapFixture().cities, MAP_START + 48 * HOUR_MS)
    expect(values.map((c) => c.hour)).toEqual([null, null, null])
  })
})

describe('parseMapPoint', () => {
  it.each([
    ['50.0612,19.9366', '@50.06,19.94'],
    ['-0.001,-179.999', '@0,-180'],
    ['3094802', '3094802'],
    ['3094802-krakow', '3094802']
  ])('reads %s as %s', (value, slug) => expect(parseMapPoint(value)).toBe(slug))

  it.each([undefined, null, '', 'abc', '999,0', '0,181', '@50,19', '50,', '0', ['50,19']])(
    'gives null for %j',
    (value) => expect(parseMapPoint(value)).toBeNull()
  )
})

describe('parseMapHour', () => {
  it.each([
    ['5', 5],
    ['0', 0],
    ['47', 47],
    ['99', 47],
    ['abc', 0],
    ['-3', 0],
    ['1.5', 0],
    ['', 0],
    [undefined, 0],
    [null, 0],
    [['3', '4'], 0]
  ])('reads %j as %i', (value, hour) => {
    expect(parseMapHour(value)).toBe(hour)
  })
})

describe('temperatureBand', () => {
  it.each([
    [-12, 'freezing'],
    [-0.6, 'freezing'],
    [-0.4, 'cold'],
    [9.4, 'cold'],
    [9.6, 'mild'],
    [20, 'warm'],
    [30, 'hot'],
    [null, null],
    [Number.NaN, null]
  ])('puts %s in the band of the degrees shown: %s', (celsius, band) => {
    expect(temperatureBand(celsius)).toBe(band)
  })
})

describe('markersWithRoom', () => {
  const box = (x: number, y: number, width = 60) => ({ x, y, width, height: 50 })

  it('keeps the earlier of two that overlap', () => {
    expect(markersWithRoom([box(100, 100), box(140, 120), box(200, 100)])).toEqual([
      true,
      false,
      true
    ])
  })

  it('lets markers touch, and uses the room of a hidden one', () => {
    expect(markersWithRoom([box(0, 0), box(40, 0), box(60, 0), box(0, 50)])).toEqual([
      true,
      false,
      true,
      true
    ])
  })
})
