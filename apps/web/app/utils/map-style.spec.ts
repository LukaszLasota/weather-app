import type { StyleSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { adaptMapStyle, mapStyleUrl } from './map-style'

const NAME = ['coalesce', ['get', 'name_en'], ['get', 'name']]
const CITY = ['==', ['get', 'class'], 'city']

/** The kinds of layers the OpenFreeMap styles have. */
const style = {
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    {
      id: 'city',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: CITY,
      layout: { 'text-field': NAME, 'text-size': 12 }
    },
    {
      id: 'road-number',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      layout: { 'text-field': ['to-string', ['get', 'ref']] }
    }
  ]
} as unknown as StyleSpecification

const layer = (result: StyleSpecification, id: string) =>
  result.layers.find((l) => l.id === id) as unknown as {
    filter?: unknown
    layout?: Record<string, unknown>
  }

describe('mapStyleUrl', () => {
  it('has a background for each theme', () => {
    expect(mapStyleUrl(false)).toBe('https://tiles.openfreemap.org/styles/positron')
    expect(mapStyleUrl(true)).toBe('https://tiles.openfreemap.org/styles/dark')
  })
})

describe('adaptMapStyle', () => {
  it('puts Polish names first on the Polish page, and leaves road numbers', () => {
    const result = adaptMapStyle(style, 'pl', [])
    expect(layer(result, 'city').layout).toEqual({
      'text-field': ['coalesce', ['get', 'name:pl'], NAME],
      'text-size': 12
    })
    expect(layer(result, 'road-number')).toEqual(layer(style, 'road-number'))
    expect(layer(result, 'background')).toEqual(layer(style, 'background'))
  })

  it('keeps the English labels on the English page, without regions', () => {
    const result = adaptMapStyle(style, 'en', [])
    expect(layer(result, 'city').layout).toEqual(layer(style, 'city').layout)
    expect(layer(result, 'city').filter).toEqual(['all', CITY, ['!=', ['get', 'class'], 'state']])
    expect(layer(result, 'road-number')).toEqual(layer(style, 'road-number'))
  })

  it('takes the labels of the marked cities away, by their position', () => {
    const krakow = { latitude: 50, longitude: 20 }
    const { filter } = layer(adaptMapStyle(style, 'en', [krakow]), 'city')
    const ring = [
      [19.97, 49.97],
      [20.03, 49.97],
      [20.03, 50.03],
      [19.97, 50.03],
      [19.97, 49.97]
    ]
    expect(filter).toEqual([
      'all',
      CITY,
      ['!=', ['get', 'class'], 'state'],
      [
        'any',
        ['!', ['in', ['get', 'class'], ['literal', ['city', 'town']]]],
        ['!', ['within', { type: 'MultiPolygon', coordinates: [[ring]] }]]
      ]
    ])
  })
})
