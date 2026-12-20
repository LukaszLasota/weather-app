import { describe, expect, it } from 'vitest'
import {
  type DailyValues,
  IncompleteSeriesError,
  MONTH_DAYS,
  computeNormals,
  percentile,
  seriesRange
} from './normals.js'

/** Every date of seriesRange(), filled by `values(date, year)`. */
function series(values: (date: string, year: number) => Partial<DailyValues>): DailyValues[] {
  const { start, end } = seriesRange()
  const days: DailyValues[] = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10)
    days.push({
      date,
      temperatureMax: 10,
      temperatureMin: 0,
      temperatureMean: 5,
      precipitation: 0,
      snowfall: 0,
      ...values(date, Number(date.slice(0, 4)))
    })
  }
  return days
}

describe('seriesRange', () => {
  it('is the period with a week on each side', () => {
    expect(seriesRange()).toEqual({ start: '1990-12-25', end: '2021-01-07' })
  })
})

describe('percentile', () => {
  it('interpolates between ranks', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(percentile([1, 2, 3, 4], 0.1)).toBeCloseTo(1.3)
    expect(percentile([7], 0.9)).toBe(7)
  })
})

describe('computeNormals', () => {
  it('gives every calendar day, 29 February included', () => {
    const normals = computeNormals(series(() => ({})))
    expect(MONTH_DAYS).toHaveLength(366)
    expect([...normals.keys()]).toEqual(MONTH_DAYS)
    expect(normals.get('02-29')).toBeDefined()
  })

  it('takes 15 days of each year 1991–2020, across the turn of the year', () => {
    // Each year is as warm as its number in the period: 1991 → 1 … 2020 → 30.
    const normals = computeNormals(series((_, year) => ({ temperatureMax: year - 1990 })))
    expect(normals.get('06-15')!.temperatureMax).toMatchObject({ mean: 15.5, p10: 3.9, p90: 27.1 })
    // 1 January takes a week of the year before: (8 × 15.5 + 7 × 14.5) / 15.
    expect(normals.get('01-01')!.temperatureMax.mean).toBe(15)
    // 31 December takes a week of the next year.
    expect(normals.get('12-31')!.temperatureMax.mean).toBe(16)
  })

  it('keeps the record of the day itself with its year, not of its window', () => {
    const normals = computeNormals(
      series((date, year) => ({
        temperatureMax: date === '2003-06-16' ? 40 : date === '1994-06-15' ? 33.33 : 20,
        temperatureMin: year === 1991 ? -30 : -5,
        precipitation: date === '2010-05-17' ? 80 : 1
      }))
    )
    // 2003-06-16 is in the window of 06-15 but is not 06-15.
    expect(normals.get('06-15')!.temperatureMax).toMatchObject({ record: 33.3, recordYear: 1994 })
    expect(normals.get('06-16')!.temperatureMax).toMatchObject({ record: 40, recordYear: 2003 })
    expect(normals.get('03-01')!.temperatureMin).toMatchObject({ record: -30, recordYear: 1991 })
    expect(normals.get('05-17')!.precipitation).toMatchObject({ record: 80, recordYear: 2010 })
  })

  it('takes 28 February into the sample of 29 February in a common year, not into its records', () => {
    const normals = computeNormals(
      series((date) => ({
        temperatureMax: date === '1991-02-28' ? 25 : date === '1996-02-29' ? 9 : 1
      }))
    )
    expect(normals.get('02-28')!.temperatureMax).toMatchObject({ record: 25, recordYear: 1991 })
    expect(normals.get('02-29')!.temperatureMax).toMatchObject({ record: 9, recordYear: 1996 })
    // 1991-02-28 is in the sample of 29 February twice (its own day and the window of 1991).
    expect(normals.get('02-29')!.temperatureMax.mean).toBeGreaterThan(1)
  })

  it('counts wet days from 1 mm', () => {
    const normals = computeNormals(
      series((date) => ({ precipitation: Number(date.slice(8)) % 2 === 0 ? 1 : 0.9 }))
    )
    const wetShare = normals.get('07-10')!.precipitation.wetShare
    expect(wetShare).toBeGreaterThan(0.4)
    expect(wetShare).toBeLessThan(0.6)
    expect(computeNormals(series(() => ({}))).get('07-10')!.precipitation).toMatchObject({
      mean: 0,
      p90: 0,
      wetShare: 0
    })
  })

  it('skips a few missing values but refuses a broken series', () => {
    const someMissing = series((date) => ({
      snowfall: date.startsWith('1995') ? null : 2
    }))
    expect(computeNormals(someMissing).get('01-10')!.snowfall).toMatchObject({ mean: 2, record: 2 })

    const noDay = series(() => ({})).filter((day) => day.date !== '2000-03-03')
    expect(() => computeNormals(noDay)).toThrow(IncompleteSeriesError)

    const noSnow = series((date) => ({ snowfall: date.startsWith('1995') ? 1 : null }))
    expect(() => computeNormals(noSnow)).toThrow(/Too few values of snowfall/)
  })
})
