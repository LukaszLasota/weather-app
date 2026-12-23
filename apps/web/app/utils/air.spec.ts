import { describe, expect, it } from 'vitest'
import { airFixture } from '../../test/air-fixture'
import en from '../../i18n/locales/en.json'
import { BAND_CLASS, POLISH_INDEX, airBand, isAir } from './air'

describe('airBand', () => {
  it('follows the bands of the European index', () => {
    expect([0, 20, 20.1, 40, 60, 61, 80, 81, 100, 101, 300].map(airBand)).toEqual([
      'good',
      'good',
      'fair',
      'fair',
      'moderate',
      'poor',
      'poor',
      'veryPoor',
      'veryPoor',
      'extreme',
      'extreme'
    ])
  })

  it('has a word for each band and each Polish index', () => {
    expect(Object.keys(en.air.european)).toEqual(Object.keys(BAND_CLASS))
    expect(Object.keys(en.air.polish)).toEqual(POLISH_INDEX.map(({ word }) => word))
  })
})

describe('isAir', () => {
  it('accepts the answer, also with a part missing, and nothing else', () => {
    expect(isAir(airFixture())).toBe(true)
    expect(isAir({ model: null, station: null })).toBe(true)
    for (const body of ['<html>', null, {}, { model: null }, { model: 1, station: null }])
      expect(isAir(body)).toBe(false)
  })
})
