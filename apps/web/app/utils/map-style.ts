import type { GeoJSONSourceSpecification, StyleSpecification } from 'maplibre-gl'
import type { StationTone } from './map-layers'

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
 * regions. `names` are colours for the names, for the dark background: its own
 * are dark grey on black, and black on the sea.
 */
export function adaptMapStyle(
  style: StyleSpecification,
  language: 'pl' | 'en',
  marked: readonly Point[],
  names: NameColors | null = null
): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) =>
      withoutCovered(translated(readable(layer, names), language), marked)
    )
  }
}

/** Of the names on the background. */
export type NameColors = Record<'text' | 'halo', string>

/** What our own layer draws: areas or points, each in the colour of its tone. */
export type MapOverlay =
  | {
      kind: 'areas'
      items: { id: string; tone: StationTone; polygons: [number, number][][][]; chosen: boolean }[]
    }
  | { kind: 'points'; items: (Point & { id: string; tone: StationTone })[] }

export type OverlayColors = Record<'outline' | 'border' | 'accent' | StationTone, string>

/** A worse value is also a bigger point: the colour is not the only sign. */
const RADIUS: Record<StationTone, number> = { none: 4, calm: 5, warning: 6.5, severe: 8, bad: 9.5 }

/** The layer whose features a click looks for. */
export const OVERLAY = 'wh-overlay'

/** A style with our layer: areas under the background's labels, points over everything. */
export function withOverlay(
  style: StyleSpecification,
  overlay: MapOverlay | null,
  colors: OverlayColors
): StyleSpecification {
  if (!overlay) return style
  const source = { type: 'geojson', data: geojson(overlay, colors) } as const
  const sources = { ...style.sources, [OVERLAY]: source }
  if (overlay.kind === 'points') {
    const points: Layer = {
      id: OVERLAY,
      type: 'circle',
      source: OVERLAY,
      paint: {
        'circle-color': ['get', 'fill'],
        'circle-radius': ['get', 'radius'],
        'circle-stroke-color': ['get', 'line'],
        'circle-stroke-width': 1
      }
    }
    return { ...style, sources, layers: [...style.layers, points] }
  }
  const areas: Layer[] = [
    {
      id: OVERLAY,
      type: 'fill',
      source: OVERLAY,
      paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': ['get', 'opacity'] }
    },
    {
      id: `${OVERLAY}-line`,
      type: 'line',
      source: OVERLAY,
      paint: { 'line-color': ['get', 'line'], 'line-width': ['get', 'width'] }
    }
  ]
  const labels = style.layers.findIndex((layer) => layer.type === 'symbol')
  const at = labels === -1 ? style.layers.length : labels
  return { ...style, sources, layers: style.layers.toSpliced(at, 0, ...areas) }
}

function geojson(overlay: MapOverlay, colors: OverlayColors): GeoJSONSourceSpecification['data'] {
  if (overlay.kind === 'points') {
    return {
      type: 'FeatureCollection',
      features: overlay.items.map(({ id, tone, latitude, longitude }) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [longitude, latitude] },
        properties: { id, fill: colors[tone], line: colors.outline, radius: RADIUS[tone] }
      }))
    }
  }
  return {
    type: 'FeatureCollection',
    features: overlay.items
      // The chosen one last: its outline goes over its neighbours'.
      .toSorted((a, b) => Number(a.chosen) - Number(b.chosen))
      .map(({ id, tone, polygons, chosen }) => ({
        type: 'Feature',
        geometry: { type: 'MultiPolygon', coordinates: polygons },
        properties: {
          id,
          fill: colors[tone],
          // Clear, but there: a click finds a county without a warning too.
          opacity: tone === 'none' ? 0 : 0.6,
          line: chosen ? colors.accent : tone === 'none' ? colors.border : colors.outline,
          width: chosen ? 3 : 0.75
        }
      }))
  }
}

const NAMED = ['place', 'water_name']
/** A dot the dark style asks for, which its pictures do not have. */
const MISSING_DOT = '"circle-11"'

function readable(layer: Layer, names: NameColors | null): Layer {
  if (!names || layer.type !== 'symbol' || !NAMED.includes(layer['source-layer'] ?? ''))
    return layer
  const { 'icon-image': icon, ...layout } = layer.layout ?? {}
  return {
    ...layer,
    layout: JSON.stringify(icon ?? '').includes(MISSING_DOT) ? layout : layer.layout,
    paint: {
      ...layer.paint,
      'text-color': names.text,
      'text-halo-color': names.halo,
      'text-halo-width': 1.4
    }
  } as Layer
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
