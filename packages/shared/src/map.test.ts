import { describe, expect, it } from 'vitest'
import { gridKey } from './grid.js'
import { MAP_CITIES, mapCitiesQuerySchema } from './map.js'

describe('MAP_CITIES', () => {
  it('has the 18 voivodeship capitals and three more towns, each once', () => {
    expect(MAP_CITIES).toHaveLength(21)
    expect(new Set(MAP_CITIES.map((c) => c.id)).size).toBe(21)
    expect(new Set(MAP_CITIES.map((c) => c.name.pl)).size).toBe(21)
  })

  it('places every city in Poland, in a forecast cell of its own', () => {
    for (const { name, latitude, longitude } of MAP_CITIES) {
      expect(latitude, name.pl).toBeGreaterThan(49)
      expect(latitude, name.pl).toBeLessThan(54.9)
      expect(longitude, name.pl).toBeGreaterThan(14.1)
      expect(longitude, name.pl).toBeLessThan(24.2)
    }
    expect(new Set(MAP_CITIES.map((c) => gridKey(c.latitude, c.longitude))).size).toBe(21)
  })
})

describe('mapCitiesQuerySchema', () => {
  it('defaults to English and rejects other languages', () => {
    expect(mapCitiesQuerySchema.parse({})).toEqual({ lang: 'en' })
    expect(mapCitiesQuerySchema.parse({ lang: 'pl' })).toEqual({ lang: 'pl' })
    expect(mapCitiesQuerySchema.safeParse({ lang: 'de' }).success).toBe(false)
  })
})
