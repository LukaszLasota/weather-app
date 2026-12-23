import { climateYearSchema } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { type DailyValues, IncompleteSeriesError } from './normals.js'
import { lastFullYear, missingYears, summariseYear, yearsRange } from './years.js'

/** Every day from `from` to `to` (years), the same but for `change`. */
function series(from: number, to = from, change: Record<string, Partial<DailyValues>> = {}) {
  const days: DailyValues[] = []
  for (let t = Date.UTC(from, 0, 1); t < Date.UTC(to + 1, 0, 1); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10)
    days.push({
      date,
      temperatureMax: 12,
      temperatureMin: 4,
      temperatureMean: 8,
      precipitation: 1,
      snowfall: null,
      ...change[date]
    })
  }
  return days
}

describe('summariseYear', () => {
  it('has the mean, the records with their days, and the sum of the year', () => {
    const days = series(1963, 1964, {
      '1963-01-10': { temperatureMin: -25.14, temperatureMean: -20 },
      '1963-07-20': { temperatureMax: 34.26 },
      '1963-08-02': { precipitation: 61.4 },
      // Another year of the same series does not count.
      '1964-01-01': { temperatureMin: -40, temperatureMax: 45, precipitation: 200 }
    })
    const year = summariseYear(1963, days)
    expect(year).toEqual({
      year: 1963,
      // (364 × 8 − 20) / 365
      mean: 7.92,
      warmest: { value: 34.3, date: '1963-07-20' },
      coldest: { value: -25.1, date: '1963-01-10' },
      wettest: { value: 61.4, date: '1963-08-02' },
      precipitation: 425.4
    })
    expect(climateYearSchema.parse(year)).toEqual(year)
  })

  it('takes the earliest day of a tie, and counts 29 February', () => {
    const year = summariseYear(
      1940,
      series(1940, 1940, {
        '1940-02-29': { temperatureMin: -9 },
        '1940-12-24': { temperatureMin: -9 }
      })
    )
    expect(year.coldest).toEqual({ value: -9, date: '1940-02-29' })
    expect(year.warmest.date).toBe('1940-01-01')
    expect(year.precipitation).toBe(366)
  })

  it('leaves out a day without a value, up to five a year', () => {
    // ERA5 has no precipitation for its first day.
    const first = summariseYear(1940, series(1940, 1940, { '1940-01-01': { precipitation: null } }))
    expect(first.precipitation).toBe(365)
    expect(first.wettest.date).toBe('1940-01-02')

    const without = (count: number) =>
      series(2001).map((day, i) => (i < count ? { ...day, temperatureMean: null } : day))
    expect(summariseYear(2001, without(5)).mean).toBe(8)
    expect(() => summariseYear(2001, without(6))).toThrow(IncompleteSeriesError)
  })

  it('refuses a year whose last days ERA5 does not have yet', () => {
    const until30 = { '2001-12-31': { temperatureMax: null } }
    expect(() => summariseYear(2001, series(2001, 2001, until30))).toThrow(IncompleteSeriesError)
  })

  it('refuses a year that is not whole in the series', () => {
    expect(() => summariseYear(2001, series(2001).slice(0, 300))).toThrow(IncompleteSeriesError)
    expect(() => summariseYear(2002, series(2001))).toThrow(IncompleteSeriesError)
  })
})

describe('lastFullYear', () => {
  it('counts the past year from 10 January, when ERA5 has its last days', () => {
    expect(lastFullYear(new Date('2026-12-23T01:30:00Z'))).toBe(2025)
    expect(lastFullYear(new Date('2027-01-09T23:59:59Z'))).toBe(2025)
    expect(lastFullYear(new Date('2027-01-10T00:00:00Z'))).toBe(2026)
  })
})

describe('missingYears', () => {
  it('has runs of the years not there, none longer than asked for', () => {
    expect(missingYears(new Set(), 1951, 5)).toEqual([
      { from: 1940, to: 1944 },
      { from: 1945, to: 1949 },
      { from: 1950, to: 1951 }
    ])
    expect(missingYears(new Set([1940, 1941, 1944]), 1947, 5)).toEqual([
      { from: 1942, to: 1943 },
      { from: 1945, to: 1947 }
    ])
    expect(missingYears(new Set([1940, 1941]), 1941, 5)).toEqual([])
  })
})

it('yearsRange is from the first to the last day', () => {
  expect(yearsRange(1940, 1944)).toEqual({ start: '1940-01-01', end: '1944-12-31' })
})
