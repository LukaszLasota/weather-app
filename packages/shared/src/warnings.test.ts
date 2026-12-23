import { describe, expect, it } from 'vitest'
import { hydroWarningSchema, meteoWarningSchema, warningsResponseSchema } from './warnings.js'

const meteo = {
  id: 'Sk20261121110027236',
  event: 'Oblodzenie',
  level: 1,
  probability: 70,
  from: '2026-11-22T00:00:00.000Z',
  to: '2026-11-22T07:00:00.000Z',
  publishedAt: '2026-11-21T11:00:00.000Z',
  text: 'Miejscami…',
  comment: null,
  counties: ['2263']
}

describe('warnings', () => {
  it('a weather warning has a level, an end and counties', () => {
    expect(meteoWarningSchema.safeParse(meteo).success).toBe(true)
    for (const wrong of [{ level: 0 }, { level: null }, { to: null }, { counties: [] }])
      expect(meteoWarningSchema.safeParse({ ...meteo, ...wrong }).success).toBe(false)
  })

  it('a drought has no level and no end', () => {
    const drought = {
      ...meteo,
      level: null,
      to: null,
      areas: [{ voivodeship: '30', description: 'Warta' }]
    }
    expect(hydroWarningSchema.safeParse(drought).success).toBe(true)
  })

  it('a list that could not be fetched is null, not empty', () => {
    const meteoPart = {
      fetchedAt: '2026-12-23T14:00:00.000Z',
      stale: false,
      complete: true,
      warnings: [meteo]
    }
    expect(warningsResponseSchema.safeParse({ meteo: meteoPart, hydro: null }).success).toBe(true)
    expect(warningsResponseSchema.safeParse({ meteo: meteoPart }).success).toBe(false)
  })
})
