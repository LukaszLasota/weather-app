import { describe, expect, it } from 'vitest'
import { gaugeFixture } from '../../test/rivers-fixture'
import { isNearestGauge, riverScale, riverTrend } from './rivers'

const trend = (change24h: number | null) => riverTrend({ ...gaugeFixture().reading!, change24h })

describe('riverTrend', () => {
  it('needs 5 cm a day for a rise or a fall', () => {
    expect([5, 4, 0, -4, -5].map(trend)).toEqual([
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
  it('has levels below the zero on the bar too', () => {
    const low = gaugeFixture({ warningLevel: -200, alarmLevel: -100 })
    expect(riverScale(low, 50)).toEqual({ level: 100, warning: 0, alarm: 40 })
    expect(riverScale(low, -250)).toEqual({ level: 0, warning: 29, alarm: 87 })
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
