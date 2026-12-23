import { describe, expect, it } from 'vitest'
import { mapCitiesQuerySchema } from './map.js'

describe('mapCitiesQuerySchema', () => {
  it('defaults to English and rejects other languages', () => {
    expect(mapCitiesQuerySchema.parse({})).toEqual({ lang: 'en' })
    expect(mapCitiesQuerySchema.parse({ lang: 'pl' })).toEqual({ lang: 'pl' })
    expect(mapCitiesQuerySchema.safeParse({ lang: 'de' }).success).toBe(false)
  })
})
