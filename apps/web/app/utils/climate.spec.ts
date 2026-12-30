import { afterEach, describe, expect, it, vi } from 'vitest'
import { climateFixture } from '../../test/climate-fixture'
import {
  fromToday,
  anomaly,
  isClimate,
  pastOf,
  pastTotals,
  position,
  reading,
  scaleFor,
  standoutDay,
  todayOf,
  verdictOf,
  verdictTone,
  weekOf
} from './climate'

const spread = { mean: 2.7, p10: -3.4, p90: 8.7 }

describe('verdictOf', () => {
  it.each([
    [8.8, 'muchWarmer'],
    [8.7, 'warmer'],
    [4.2, 'warmer'],
    [4.1, 'normal'],
    [1.3, 'normal'],
    [1.2, 'cooler'],
    [-3.4, 'cooler'],
    [-3.5, 'muchCooler']
  ] as const)('%d against mean 2.7, 10th −3.4, 90th 8.7 is %s', (value, expected) => {
    expect(verdictOf(value, spread)).toBe(expected)
  })

  it('gives each verdict its tone', () => {
    expect(verdictTone('muchWarmer')).toBe('warm')
    expect(verdictTone('cooler')).toBe('cool')
    expect(verdictTone('normal')).toBe('neutral')
  })
})

describe('the days of an answer', () => {
  it('splits 30 past days, today and 7 days ahead', () => {
    const climate = climateFixture()
    expect(pastOf(climate)).toHaveLength(30)
    expect(weekOf(climate)).toHaveLength(8)
    expect(todayOf(climate)?.date).toBe('2026-12-20')
  })

  it('reads a day against its normal, and nothing without one', () => {
    const today = todayOf(climateFixture())!
    expect(reading(today, 'max')).toMatchObject({ value: 8.4, verdict: 'warmer' })
    expect(reading(today, 'min')).toMatchObject({ value: 1, verdict: 'warmer' })
    expect(reading({ ...today, normal: null }, 'max')).toBeNull()
    expect(
      reading({ ...today, actual: { ...today.actual, temperatureMax: null } }, 'max')
    ).toBeNull()
  })

  it('finds the first day of the week outside 8 years in 10', () => {
    const found = standoutDay(weekOf(climateFixture()))
    expect(found).toMatchObject({ value: 9.4, verdict: 'muchWarmer' })
    expect(found?.day.date).toBe('2026-12-21')
  })
})

describe('an answer kept since an earlier day', () => {
  afterEach(() => void vi.useRealTimers())

  it.each([
    // Midnight in Kraków is an hour before midnight UTC.
    ['2026-12-20T22:59:00Z', '2026-12-20', 8],
    ['2026-12-20T23:01:00Z', '2026-12-21', 7],
    ['2026-12-22T12:00:00Z', '2026-12-22', 6]
  ])('has today at the place in its place at %s', (now, today, left) => {
    vi.useFakeTimers({ now: Date.parse(now) })
    const climate = fromToday(climateFixture())!
    expect(todayOf(climate)?.date).toBe(today)
    expect(weekOf(climate)).toHaveLength(left)
    expect(pastOf(climate)).toHaveLength(30)
    expect(isClimate(climate)).toBe(true)
  })

  it.each([
    ['has no today', '2026-12-30T12:00:00Z'],
    // By a clock behind the server's: the 30 days before today are not all there.
    ['is from tomorrow', '2026-12-19T22:00:00Z']
  ])('is of no use when it %s', (_, now) => {
    vi.useFakeTimers({ now: Date.parse(now) })
    expect(fromToday(climateFixture())).toBeNull()
  })
})

describe('pastTotals', () => {
  it('counts a day exactly at the normal as neither warmer nor cooler', () => {
    const [day] = pastOf(climateFixture())
    const normal = day!.normal!.temperatureMean.mean
    const level = { ...day!, actual: { ...day!.actual, temperatureMean: normal } }
    const totals = pastTotals([level])
    expect([totals.warmerDays, totals.coolerDays]).toEqual([0, 0])
  })

  it('sums the 30 days before today', () => {
    const totals = pastTotals(pastOf(climateFixture()))
    expect(totals.days).toBe(30)
    expect(totals.meanAnomaly).toBeCloseTo(-2.6, 1)
    expect(totals.warmerDays + totals.coolerDays).toBeLessThanOrEqual(30)
    expect(totals.precipitation).toBeCloseTo(50.7, 1)
    expect(totals.precipitationNormal).toBeCloseTo(38.9, 1)
    expect(totals.wetDays).toBe(12)
    expect(totals.wetDaysNormal).toBeCloseTo(9.5, 1)
    expect(totals.snowfall).toBeCloseTo(12.5, 1)
    expect(totals.showSnow).toBe(true)
    expect(totals.coldest).toEqual({ date: '2026-12-02', value: -14.2 })
  })

  it('leaves out days without a normal or a value, and hides snow that never falls', () => {
    const days = pastOf(climateFixture()).map((day) => ({
      ...day,
      actual: { ...day.actual, snowfall: 0 },
      normal: day.normal && { ...day.normal, snowfall: { ...day.normal.snowfall, mean: 0 } }
    }))
    days[0] = { ...days[0]!, normal: null }
    days[1] = { ...days[1]!, actual: { ...days[1]!.actual, precipitation: null } }
    const totals = pastTotals(days)
    expect(totals.days).toBe(28)
    expect(totals.showSnow).toBe(false)
    expect(pastTotals([]).meanAnomaly).toBeNull()
  })

  it('reads an anomaly from the mean temperatures', () => {
    const day = todayOf(climateFixture())!
    expect(anomaly(day)).toBeCloseTo(4.4, 5)
    expect(anomaly({ ...day, normal: null })).toBeNull()
  })
})

describe('scales', () => {
  it('rounds to multiples of 5, at least 10 wide', () => {
    expect(scaleFor([-3.4, 9.4])).toEqual({ lo: -5, hi: 10 })
    expect(scaleFor([1, 2])).toEqual({ lo: -5, hi: 10 })
    expect(scaleFor([])).toEqual({ lo: -10, hi: 10 })
  })

  it('places a value on a scale, clamped to its ends', () => {
    expect(position(0, { lo: -10, hi: 10 })).toBe(50)
    expect(position(30, { lo: -10, hi: 10 })).toBe(100)
    expect(position(-30, { lo: -10, hi: 10 })).toBe(0)
  })
})

describe('isClimate', () => {
  it('accepts an answer of the API and refuses other bodies', () => {
    expect(isClimate(climateFixture())).toBe(true)
    expect(isClimate('<!doctype html>')).toBe(false)
    expect(isClimate({ ...climateFixture(), days: [] })).toBe(false)
    expect(isClimate({ ...climateFixture(), normals: null })).toBe(false)
    // A missing value is not "no data": it would read as a verdict.
    const days = climateFixture().days.map((day) => ({
      ...day,
      actual: { ...day.actual, temperatureMax: undefined }
    }))
    expect(isClimate({ ...climateFixture(), days })).toBe(false)
    const text = climateFixture().days.map((day) => ({
      ...day,
      actual: { ...day.actual, snowfall: '0' }
    }))
    expect(isClimate({ ...climateFixture(), days: text })).toBe(false)
    const noNormal = climateFixture().days.map(({ normal: _, ...day }) => day)
    expect(isClimate({ ...climateFixture(), days: noNormal })).toBe(false)
  })
})
