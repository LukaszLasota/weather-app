import { describe, expect, it } from 'vitest'
import { coordsSlug, parsePlaceSlug, placeSlug } from './place-slug'

describe('placeSlug', () => {
  it('joins the id and a plain Latin form of the name', () => {
    expect(placeSlug({ id: 3094802, name: 'Kraków' })).toBe('3094802-krakow')
    expect(placeSlug({ id: 1, name: 'Łódź' })).toBe('1-lodz')
    expect(placeSlug({ id: 2, name: 'Bielsko-Biała' })).toBe('2-bielsko-biala')
    expect(placeSlug({ id: 3, name: 'São Paulo' })).toBe('3-sao-paulo')
    expect(placeSlug({ id: 4, name: 'Straße  am  See!' })).toBe('4-strasse-am-see')
  })

  it('gives the id alone when nothing Latin is left', () => {
    expect(placeSlug({ id: 1850147, name: '東京' })).toBe('1850147')
    expect(placeSlug({ id: 5, name: '' })).toBe('5')
  })
})

describe('coordsSlug', () => {
  it('rounds to 2 places (about 1 km)', () => {
    expect(coordsSlug(50.0614, 19.9366)).toBe('@50.06,19.94')
    expect(coordsSlug(-33.8688, 151.2093)).toBe('@-33.87,151.21')
    expect(coordsSlug(-0.001, 0)).toBe('@0,0')
  })
})

describe('parsePlaceSlug', () => {
  it('reads an id slug, with or without the name', () => {
    expect(parsePlaceSlug('3094802-krakow')).toEqual({ kind: 'id', id: 3094802 })
    expect(parsePlaceSlug('1850147')).toEqual({ kind: 'id', id: 1850147 })
    expect(parsePlaceSlug('2147483647-x')).toEqual({ kind: 'id', id: 2147483647 })
  })

  it('reads coordinates', () => {
    expect(parsePlaceSlug('@50.06,19.94')).toEqual({ kind: 'coords', lat: 50.06, lon: 19.94 })
    expect(parsePlaceSlug('@-90,180')).toEqual({ kind: 'coords', lat: -90, lon: 180 })
    expect(parsePlaceSlug('@-0,0.1234')).toEqual({ kind: 'coords', lat: 0, lon: 0.1234 })
  })

  it.each([
    'abc',
    '@999,0',
    '0-x',
    '@50.06',
    '',
    '-5',
    '2147483648',
    '12345678901',
    '@50.06,19.94,1',
    '@50.12345,19',
    '@90.5,0',
    '@0,-180.01',
    '@1e1,0',
    '@ 50,19',
    '3094802krakow'
  ])('rejects %j', (slug) => {
    expect(parsePlaceSlug(slug)).toBeNull()
  })
})
