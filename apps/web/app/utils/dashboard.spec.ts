import { tileKey } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { placeFixture } from '../../test/dashboard-fixture'
import { asSavedPlace, linePath, rangeOf, starterTiles, totalOf } from './dashboard'

describe('starterTiles', () => {
  it('has six tiles for a place in Poland, and no warnings abroad', () => {
    const kinds = (latitude: number) =>
      starterTiles({ ...placeFixture(1), latitude }).map(({ kind, size }) => `${kind} ${size}`)
    expect(kinds(50)).toEqual([
      'now small',
      'normal small',
      'hours wide',
      'days wide',
      'air small',
      'warnings small'
    ])
    expect(kinds(10)).toEqual(['now small', 'normal small', 'hours wide', 'days wide', 'air small'])
  })

  it('has each tile once, for that place', () => {
    const tiles = starterTiles(placeFixture(7))
    expect(new Set(tiles.map(tileKey)).size).toBe(tiles.length)
    expect(tiles.every(({ place }) => place.id === 7)).toBe(true)
  })
})

describe('asSavedPlace', () => {
  const viewed = { names: { pl: 'Oslo' }, latitude: 59.91, longitude: 10.75, slug: '3143244-oslo' }

  it('takes what a tile keeps of a place viewed last', () => {
    expect(asSavedPlace({ ...viewed, id: 3143244 })).toEqual({
      id: 3143244,
      names: { pl: 'Oslo' },
      admin1: null,
      country: null,
      latitude: 59.91,
      longitude: 10.75
    })
  })

  it('gives none for the position of the person, which has no id', () => {
    expect(asSavedPlace({ ...viewed, id: null })).toBeNull()
  })
})

describe('rangeOf and totalOf', () => {
  it('leave out what is not known', () => {
    expect(rangeOf([3, null, -2, NaN, 0])).toEqual({ min: -2, max: 3 })
    expect(totalOf([0.5, null, 1])).toBe(1.5)
  })

  it('are null when nothing is known, which is not zero', () => {
    expect(rangeOf([null, null])).toBeNull()
    expect(rangeOf([])).toBeNull()
    expect(totalOf([null])).toBeNull()
    expect(totalOf([0])).toBe(0)
  })
})

describe('linePath', () => {
  it('goes through the middle of each step, with the highest at the top', () => {
    expect(linePath([0, 10], { min: 0, max: 10 })).toBe('M25 100L75 0')
  })

  it('breaks where a value is missing', () => {
    const range = { min: 0, max: 10 }
    expect(linePath([0, null, 10, 5], range)).toBe('M12.5 100M62.5 0L87.5 50')
    expect(linePath([null, null], range)).toBe('')
  })

  it('stays flat when all values are the same', () => {
    expect(linePath([4, 4], { min: 4, max: 4 })).toBe('M25 100L75 100')
  })
})
