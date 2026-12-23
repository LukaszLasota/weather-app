import type { ClimateYear } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { archiveRecords, archiveTrend, wholeSpan } from './archive-summary.js'

const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const year = (year: number, change: Partial<ClimateYear> = {}): ClimateYear => ({
  year,
  mean: 8,
  warmest: { value: 30, date: `${year}-07-01` },
  coldest: { value: -15, date: `${year}-01-20` },
  wettest: { value: 40, date: `${year}-06-10` },
  precipitation: 600,
  ...change
})

describe('wholeSpan', () => {
  it('is from 1940 to the last full year, or to the one before it', () => {
    expect(wholeSpan(span(1940, 2025), 2025)).toEqual({ from: 1940, to: 2025 })
    // In January, until the night adds the new year.
    expect(wholeSpan(span(1940, 2025), 2026)).toEqual({ from: 1940, to: 2025 })
  })

  it('is null while years are missing at either end or between', () => {
    expect(wholeSpan([], 2025)).toBeNull()
    expect(wholeSpan(span(1940, 2023), 2025)).toBeNull()
    expect(wholeSpan(span(1941, 2025), 2025)).toBeNull()
    expect(
      wholeSpan(
        span(1940, 2025).filter((year) => year !== 1980),
        2025
      )
    ).toBeNull()
  })
})

describe('archiveTrend', () => {
  it('has the slope of a steady change, and the two means it can be told by', () => {
    const years = span(1940, 2025).map((y) => year(y, { mean: 7 + (y - 1940) * 0.02 }))
    expect(archiveTrend(years)).toEqual({
      perDecade: 0.2,
      // The middles: 1975.5 and 2020.5.
      reference: { from: 1961, to: 1990, mean: 7.71 },
      recent: { from: 2016, to: 2025, mean: 8.61 }
    })
  })

  it('has no change in even years, and a fall below zero', () => {
    const even = archiveTrend(span(1940, 2025).map((y) => year(y)))
    expect(even.perDecade).toBe(0)
    expect(Object.is(even.perDecade, -0)).toBe(false)
    const falling = span(1940, 2025).map((y) => year(y, { mean: 1 - (y - 1940) * 0.04 }))
    expect(archiveTrend(falling)).toMatchObject({ perDecade: -0.4, recent: { mean: -2.22 } })
  })

  it('does not round to what a page shows', () => {
    const years = span(1940, 2025).map((y) => year(y, { mean: 7 + (y - 1940) * 0.02451 }))
    expect(archiveTrend(years)).toMatchObject({ perDecade: 0.2451, recent: { mean: 8.9731 } })
  })
})

describe('archiveRecords', () => {
  it('finds each record with its day, the earliest on a tie', () => {
    const years = [
      year(1940, { warmest: { value: 35.1, date: '1940-08-01' }, mean: 7.1 }),
      year(1941, { coldest: { value: -29.8, date: '1941-01-10' }, mean: 6.2 }),
      year(1942, { warmest: { value: 35.1, date: '1942-07-02' }, mean: 6.2 }),
      year(1943, { wettest: { value: 81.4, date: '1943-07-05' }, mean: 9.9 })
    ]
    expect(archiveRecords(years)).toEqual({
      warmest: { value: 35.1, date: '1940-08-01' },
      coldest: { value: -29.8, date: '1941-01-10' },
      wettest: { value: 81.4, date: '1943-07-05' },
      warmestYear: { year: 1943, mean: 9.9 },
      coldestYear: { year: 1941, mean: 6.2 }
    })
  })
})
