import type { StyleSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { AREAS } from '../../test/map-layers-fixture'
import { type MapOverlay, OVERLAY, adaptMapStyle, mapStyleUrl, withOverlay } from './map-style'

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

describe('the dark background', () => {
  const NAMES = { text: 'text', halo: 'halo' }
  const dark = {
    version: 8,
    sources: {},
    layers: [
      {
        id: 'town',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        layout: { 'text-field': NAME, 'icon-image': ['step', ['zoom'], 'circle-11', 9, ''] },
        paint: { 'text-color': 'rgb(101,101,101)', 'text-halo-width': 1.4 }
      },
      {
        id: 'sea',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        layout: { 'text-field': NAME },
        paint: { 'text-color': 'hsla(0,0%,0%,0.7)' }
      },
      {
        id: 'one-way',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        layout: { 'icon-image': 'oneway' },
        paint: { 'icon-opacity': 0.5 }
      }
    ]
  } as unknown as StyleSpecification
  const paint = (result: StyleSpecification, id: string) =>
    (result.layers.find((l) => l.id === id) as { paint?: unknown }).paint

  it('has names in the colours of the theme, which can be read', () => {
    const result = adaptMapStyle(dark, 'pl', [], NAMES)
    const readable = { 'text-color': 'text', 'text-halo-color': 'halo', 'text-halo-width': 1.4 }
    expect(paint(result, 'town')).toEqual(readable)
    expect(paint(result, 'sea')).toEqual(readable)
    expect(paint(result, 'one-way')).toEqual({ 'icon-opacity': 0.5 })
    // As they came, on the light one.
    expect(paint(adaptMapStyle(dark, 'pl', []), 'town')).toEqual(paint(dark, 'town'))
  })

  it('asks for no dot its pictures do not have', () => {
    const result = adaptMapStyle(dark, 'en', [], NAMES)
    expect(layer(result, 'town').layout).toEqual({ 'text-field': NAME })
    expect(layer(result, 'one-way').layout).toEqual({ 'icon-image': 'oneway' })
  })
})

describe('withOverlay', () => {
  const colors = {
    outline: 'outline',
    border: 'border',
    accent: 'accent',
    none: 'none',
    calm: 'calm',
    warning: 'warning',
    severe: 'severe',
    bad: 'bad'
  }
  const ids = (result: StyleSpecification) => result.layers.map((l) => l.id)
  const features = (overlay: MapOverlay) => {
    const source = withOverlay(style, overlay, colors).sources[OVERLAY] as unknown as {
      data: { features: { geometry: unknown; properties: Record<string, unknown> }[] }
    }
    return source.data.features
  }

  it('leaves the style alone without a layer', () => {
    expect(withOverlay(style, null, colors)).toBe(style)
  })

  it('draws areas under the labels, the chosen one last', () => {
    const [krakow, mielec, warsaw] = AREAS.map(({ code, polygons }) => ({ id: code, polygons }))
    const overlay: MapOverlay = {
      kind: 'areas',
      items: [
        { ...krakow!, tone: 'severe', chosen: true },
        { ...mielec!, tone: 'warning', chosen: false },
        { ...warsaw!, tone: 'none', chosen: false }
      ]
    }
    const result = withOverlay(style, overlay, colors)
    expect(ids(result)).toEqual(['background', OVERLAY, `${OVERLAY}-line`, 'city', 'road-number'])
    // The background's own style is used again for the next layer.
    expect(ids(style)).toEqual(['background', 'city', 'road-number'])
    expect(style.sources).toEqual({})
    expect(features(overlay).map((f) => f.properties)).toEqual([
      { id: '1811', fill: 'warning', opacity: 0.6, line: 'outline', width: 0.75 },
      // Without a warning it is only an outline, but a click finds it.
      { id: '1465', fill: 'none', opacity: 0, line: 'border', width: 0.75 },
      { id: '1261', fill: 'severe', opacity: 0.6, line: 'accent', width: 3 }
    ])
    expect(features(overlay)[0]!.geometry).toEqual({
      type: 'MultiPolygon',
      coordinates: mielec!.polygons
    })
  })

  it('draws points over everything, a worse one bigger', () => {
    const overlay: MapOverlay = {
      kind: 'points',
      items: [
        { id: 'a', tone: 'calm', latitude: 50, longitude: 20 },
        { id: 'b', tone: 'bad', latitude: 51, longitude: 21 }
      ]
    }
    expect(ids(withOverlay(style, overlay, colors)).at(-1)).toBe(OVERLAY)
    const [calm, bad] = features(overlay)
    expect(calm!.geometry).toEqual({ type: 'Point', coordinates: [20, 50] })
    expect(calm!.properties).toMatchObject({ id: 'a', fill: 'calm', line: 'outline' })
    expect(Number(bad!.properties.radius)).toBeGreaterThan(Number(calm!.properties.radius))
  })

  it('needs no labels in the background', () => {
    const empty: StyleSpecification = { version: 8, sources: {}, layers: [] }
    expect(ids(withOverlay(empty, { kind: 'areas', items: [] }, colors))).toEqual([
      OVERLAY,
      `${OVERLAY}-line`
    ])
  })
})
