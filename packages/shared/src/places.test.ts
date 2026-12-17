import { describe, expect, it } from 'vitest'
import { placeSchema, placeSearchQuerySchema, placeSearchResponseSchema } from './places.js'

describe('placeSearchQuerySchema', () => {
  it('trims the query and defaults the language to English', () => {
    expect(placeSearchQuerySchema.parse({ q: ' Kraków ' })).toEqual({ q: 'Kraków', lang: 'en' })
    expect(placeSearchQuerySchema.parse({ q: 'Łódź', lang: 'pl' })).toEqual({
      q: 'Łódź',
      lang: 'pl'
    })
  })

  it.each([
    ['blank', { q: '  ' }],
    ['one character', { q: 'a' }],
    ['over 100 characters', { q: 'a'.repeat(101) }],
    ['missing', {}],
    ['repeated', { q: ['Kraków', 'Wrocław'] }],
    ['an unknown language', { q: 'Kraków', lang: 'de' }]
  ])('rejects a query that is %s', (_name, query) => {
    expect(placeSearchQuerySchema.safeParse(query).success).toBe(false)
  })
})

describe('placeSchema', () => {
  const krakow = {
    id: 3094802,
    name: 'Kraków',
    latitude: 50.06143,
    longitude: 19.93658,
    country: 'Polska',
    countryCode: 'PL',
    admin1: 'Małopolskie',
    admin2: null,
    timezone: 'Europe/Warsaw',
    population: 755050
  }

  it('accepts a place with missing optional details', () => {
    expect(placeSchema.parse({ ...krakow, timezone: null, population: null })).toMatchObject({
      timezone: null,
      population: null
    })
  })

  it('accepts a search response', () => {
    expect(placeSearchResponseSchema.parse({ results: [krakow] }).results).toHaveLength(1)
    expect(placeSearchResponseSchema.parse({ results: [] }).results).toEqual([])
  })

  it('rejects a place without coordinates', () => {
    expect(placeSchema.safeParse({ ...krakow, latitude: undefined }).success).toBe(false)
  })
})
