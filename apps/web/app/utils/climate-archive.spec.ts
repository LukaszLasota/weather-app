import { describe, expect, it } from 'vitest'
import { archiveFixture } from '../../test/climate-archive-fixture'
import { changeOf, isClimateArchive, trendLine } from './climate-archive'

describe('isClimateArchive', () => {
  it('takes what the API gives, whole or being downloaded', () => {
    expect(isClimateArchive(archiveFixture())).toBe(true)
    expect(isClimateArchive({ status: 'pending', years: 25, of: 86 })).toBe(true)
  })

  it('refuses anything the components could not read', () => {
    const archive = archiveFixture()
    const [year] = archive.years
    for (const body of [
      '<!doctype html>',
      null,
      { status: 'pending' },
      { status: 'other', years: 1, of: 2 },
      { ...archive, years: [] },
      { ...archive, years: [{ ...year, mean: null }] },
      { ...archive, years: [{ ...year, warmest: null }] },
      { ...archive, trend: { perDecade: 0.2 } },
      { ...archive, records: { ...archive.records, coldestYear: null } }
    ])
      expect(isClimateArchive(body)).toBe(false)
  })
})

describe('trendLine', () => {
  it('goes through the middle of the years by the slope', () => {
    const years = archiveFixture()
      .years.slice(0, 3)
      .map((year, i) => ({ ...year, mean: [8, 9, 8.5][i]! }))
    const line = trendLine(years, 2)
    expect(line.map((value) => Number(value.toFixed(3)))).toEqual([8.3, 8.5, 8.7])
  })
})

describe('changeOf', () => {
  const change = (recent: number) =>
    changeOf(
      archiveFixture({
        trend: {
          perDecade: 0,
          reference: { from: 1961, to: 1990, mean: 8 },
          recent: { from: 2016, to: 2025, mean: recent }
        }
      })
    ).kind

  it('says "the same" where one decimal place would show no difference', () => {
    expect([change(9.4), change(8.04), change(7.97), change(7.9)]).toEqual([
      'warmer',
      'same',
      'same',
      'cooler'
    ])
  })
})
