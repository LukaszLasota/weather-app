import { describe, expect, it } from 'vitest'
import { countiesQuerySchema } from './counties.js'
import { MAX_COUNTY_POINTS } from './limits.js'

describe('countiesQuerySchema', () => {
  const parse = (lat: unknown, lon: unknown) => countiesQuerySchema.safeParse({ lat, lon })

  it('reads points as numbers', () => {
    expect(parse('50.06', '19.94').data).toEqual({ lat: [50.06], lon: [19.94] })
    expect(parse('50.06,-33.9', '19.94,151.2').data).toEqual({
      lat: [50.06, -33.9],
      lon: [19.94, 151.2]
    })
  })

  it('takes as many points as places can be saved, and no more', () => {
    const list = (count: number) => Array(count).fill('50.06').join(',')
    const max = MAX_COUNTY_POINTS
    expect(parse(list(max), list(max)).success).toBe(true)
    expect(parse(list(max + 1), list(max + 1)).success).toBe(false)
  })

  it.each([
    ['', ''],
    ['50.06', undefined],
    ['50.06,50.29', '19.94'],
    ['91', '0'],
    ['50.06', '181'],
    ['50.06,', '19.94,'],
    ['50.06', 'abc'],
    [['50.06'], ['19.94']]
  ])('rejects %j, %j', (lat, lon) => {
    expect(parse(lat, lon).success).toBe(false)
  })
})
