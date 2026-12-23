import { describe, expect, it } from 'vitest'
import { gaugeFixture } from '../../test/rivers-fixture'
import { isNearestGauge, riverScale, riverTrend } from './rivers'

const trend = (change24h: number | null) => riverTrend({ ...gaugeFixture().reading!, change24h })

describe('riverTrend', () => {
  it('needs more than 5 cm a day for a rise or a fall', () => {
    expect([6, 5, 0, -5, -6].map(trend)).toEqual([
      'rising',
      'steady',
      'steady',
      'steady',
      'falling'
    ])
    expect(trend(null)).toBeNull()
  })
})

describe('riverScale', () => {
  const gauge = gaugeFixture({ warningLevel: 460, alarmLevel: 600 })
  it('leaves room above the alarm level', () => {
    expect(riverScale(gauge, 230)).toEqual({ level: 33.3, warning: 66.7, alarm: 87 })
  })
  it('keeps a level above it all, or below the zero, on the bar', () => {
    expect(riverScale(gauge, 1200)).toEqual({ level: 100, warning: 38.3, alarm: 50 })
    expect(riverScale(gauge, -30).level).toBe(0)
  })
})

describe('isNearestGauge', () => {
  it('tells our answer from anything else', () => {
    expect(isNearestGauge({ gauge: null })).toBe(true)
    expect(isNearestGauge({ gauge: gaugeFixture() })).toBe(true)
    for (const body of ['<html>', null, {}, { gauge: 'x' }, { gauge: {} }])
      expect(isNearestGauge(body)).toBe(false)
  })
})
