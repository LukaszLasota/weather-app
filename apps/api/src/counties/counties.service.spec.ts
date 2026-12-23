import { MAP_CITIES, VOIVODESHIPS } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { CountiesService, readCounties } from './counties.service.js'

const counties = new CountiesService()
const code = (lat: number, lon: number) => counties.at(lat, lon)?.code ?? null

describe('the border file', () => {
  it('has the 380 counties of the 16 voivodeships, each with a closed border', () => {
    const areas = readCounties()
    expect(areas).toHaveLength(380)
    expect(new Set(areas.map((area) => area.code)).size).toBe(380)
    expect([...new Set(areas.map((area) => area.code.slice(0, 2)))].sort()).toEqual(
      Object.keys(VOIVODESHIPS).sort()
    )
    for (const { polygons } of areas) {
      expect(polygons.length).toBeGreaterThan(0)
      for (const ring of polygons.flat()) {
        expect(ring.length).toBeGreaterThanOrEqual(4)
        expect(ring.at(-1)).toEqual(ring[0])
      }
    }
  })
})

describe('CountiesService', () => {
  it('names the county and voivodeship of a place', () => {
    expect(counties.at(50.19693, 21.27693)).toEqual({
      code: '1811',
      name: 'mielecki',
      voivodeship: '18'
    })
    // A city with county rights, inside the county of the same name.
    expect(counties.at(50.06143, 19.93658)).toEqual({
      code: '1261',
      name: 'Kraków',
      voivodeship: '12'
    })
    expect(code(50.0, 19.7)).toBe('1206')
  })

  it('knows the county of every city on the map, and of places on the coast and the borders', () => {
    for (const city of MAP_CITIES) expect(code(city.latitude, city.longitude)).not.toBeNull()
    expect(code(54.6085, 18.8009)).toBe('2211') // Hel
    expect(code(53.9105, 14.2471)).toBe('3263') // Świnoujście
    expect(code(49.7498, 18.6354)).toBe('2403') // Cieszyn
  })

  it('gives a town right across the border the nearest county', () => {
    expect(code(49.74613, 18.62613)).toBe('2403') // Český Těšín
    expect(code(49.7419, 18.6)).toBeNull() // 2 km farther
  })

  it('has none abroad or at sea', () => {
    expect(code(52.52, 13.405)).toBeNull() // Berlin
    expect(code(49.8209, 18.2625)).toBeNull() // Ostrava
    expect(code(55.2, 17)).toBeNull()
  })
})
