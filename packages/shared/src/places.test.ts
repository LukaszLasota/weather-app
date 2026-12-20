import { describe, expect, it } from 'vitest'
import {
  placeIdParamsSchema,
  placeLookupQuerySchema,
  placeNearestQuerySchema,
  placeSchema,
  placeSearchQuerySchema,
  placeSearchResponseSchema,
  stripInvisible
} from './places.js'

describe('stripInvisible', () => {
  it('removes zero-width spaces, soft hyphens and direction marks', () => {
    expect(stripInvisible('\u200EKra\u00ADk\u200B\u061Có\u2060w\uFEFF\u200F')).toBe('Kraków')
    // Embeddings, overrides and isolates a right-to-left text wraps a name in.
    expect(stripInvisible('\u202Aa\u202Bb\u202Cc\u202Dd\u202Ee\u2066f\u2067g\u2068h\u2069')).toBe(
      'abcdefgh'
    )
  })

  it('keeps the joiners some scripts need inside words', () => {
    expect(stripInvisible('می\u200Cخواهم')).toBe('می\u200Cخواهم')
    expect(stripInvisible('क्\u200Dष')).toBe('क्\u200Dष')
  })
})

describe('placeSearchQuerySchema', () => {
  it('accepts tabs, digits and joiners inside real names', () => {
    expect(placeSearchQuerySchema.parse({ q: 'new\tyork' }).q).toBe('new\tyork')
    expect(placeSearchQuerySchema.parse({ q: '42' }).q).toBe('42')
    expect(placeSearchQuerySchema.safeParse({ q: 'می\u200Cخواهم' }).success).toBe(true)
  })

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
    ['an unknown language', { q: 'Kraków', lang: 'de' }],
    ['made of control characters', { q: '\u0000\u0000\u0000' }],
    ['a name with a control character', { q: 'Kra\u0007ków' }],
    ['zero-width spaces only', { q: '\u200B\u200B\u200B' }],
    ['soft hyphens only', { q: '\u00AD\u00AD' }],
    ['combining marks only', { q: '\u0301\u0301' }],
    ['one letter among punctuation', { q: 'a--' }]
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

describe('placeIdParamsSchema', () => {
  it('takes a GeoNames id from the path as a number', () => {
    expect(placeIdParamsSchema.parse({ id: '3094802' })).toEqual({ id: 3094802 })
    expect(placeIdParamsSchema.parse({ id: '2147483647' })).toEqual({ id: 2147483647 })
  })

  it.each(['0', '-1', '1.5', 'abc', '', ' 1', '01x', '2147483648', '9'.repeat(40)])(
    'rejects %j',
    (id) => {
      expect(placeIdParamsSchema.safeParse({ id }).success).toBe(false)
    }
  )
})

describe('placeLookupQuerySchema', () => {
  it('defaults to English and accepts Polish', () => {
    expect(placeLookupQuerySchema.parse({})).toEqual({ lang: 'en' })
    expect(placeLookupQuerySchema.parse({ lang: 'pl' })).toEqual({ lang: 'pl' })
    expect(placeLookupQuerySchema.safeParse({ lang: 'de' }).success).toBe(false)
  })
})

describe('placeNearestQuerySchema', () => {
  it('reads a point and defaults to English', () => {
    expect(placeNearestQuerySchema.parse({ lat: '50.06', lon: '19.94' })).toEqual({
      lat: 50.06,
      lon: 19.94,
      lang: 'en'
    })
    expect(placeNearestQuerySchema.parse({ lat: '-33.9', lon: '151.2', lang: 'pl' }).lang).toBe(
      'pl'
    )
  })

  it.each([
    ['no point', {}],
    ['a latitude past 90', { lat: '91', lon: '0' }],
    ['a longitude past 180', { lat: '0', lon: '180.5' }],
    ['an empty value', { lat: '', lon: '0' }],
    ['an unknown language', { lat: '0', lon: '0', lang: 'de' }]
  ])('rejects %s', (_name, query) => {
    expect(placeNearestQuerySchema.safeParse(query).success).toBe(false)
  })
})
