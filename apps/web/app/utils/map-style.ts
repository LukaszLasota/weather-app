import type { StyleSpecification } from 'maplibre-gl'

type Layer = StyleSpecification['layers'][number]

/** The OpenFreeMap background for the theme. */
export const mapStyleUrl = (dark: boolean) =>
  `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`

interface Point {
  latitude: number
  longitude: number
}

/**
 * Half a side of the square around a marked city that holds its own label's
 * point: in the tiles those are up to 0.017° away, and the nearest other city
 * or town (Siemianowice Śląskie, next to Katowice) 0.045°.
 */
const CITY_DEGREES = 0.03

/**
 * The background's style for our map. Its labels are English where a name has
 * an English form: on the Polish page the Polish name comes first. Two kinds
 * of labels go, as the markers would half cover them: those of the marked
 * cities (found by position, since names differ between languages) and of
 * regions.
 */
export function adaptMapStyle(
  style: StyleSpecification,
  language: 'pl' | 'en',
  marked: readonly Point[]
): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => withoutCovered(translated(layer, language), marked))
  }
}

function translated(layer: Layer, language: 'pl' | 'en'): Layer {
  if (language !== 'pl' || layer.type !== 'symbol') return layer
  const text = layer.layout?.['text-field']
  // Road numbers and the like have no translations.
  if (!text || !JSON.stringify(text).includes('"name')) return layer
  return {
    ...layer,
    layout: { ...layer.layout, 'text-field': ['coalesce', ['get', 'name:pl'], text] }
  } as Layer
}

function withoutCovered(layer: Layer, marked: readonly Point[]): Layer {
  if (layer.type !== 'symbol' || layer['source-layer'] !== 'place') return layer
  const filters: unknown[] = [['!=', ['get', 'class'], 'state']]
  if (layer.filter) filters.unshift(layer.filter)
  if (marked.length > 0) {
    const area = { type: 'MultiPolygon', coordinates: marked.map((point) => [square(point)]) }
    const isTown = ['in', ['get', 'class'], ['literal', ['city', 'town']]]
    filters.push(['any', ['!', isTown], ['!', ['within', area]]])
  }
  return { ...layer, filter: ['all', ...filters] } as Layer
}

/** A closed ring around a point. */
function square({ latitude, longitude }: Point): [number, number][] {
  const [west, east] = [longitude - CITY_DEGREES, longitude + CITY_DEGREES]
  const [south, north] = [latitude - CITY_DEGREES, latitude + CITY_DEGREES]
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south]
  ]
}
