import {
  type DashboardTile,
  type SavedPlace,
  type TileKind,
  type TileSize,
  canShow
} from '@weatherhub/shared'

/** The layout offered to start with: whole rows of 4 and of 2 columns. */
const STARTER: readonly [TileKind, TileSize][] = [
  ['now', 'small'],
  ['normal', 'small'],
  ['hours', 'wide'],
  ['days', 'wide'],
  ['air', 'small'],
  ['warnings', 'small']
]

/** The first dashboard for a place: what there can be for it. */
export const starterTiles = (place: SavedPlace): DashboardTile[] =>
  STARTER.filter(([kind]) => canShow(kind, place)).map(([kind, size]) => ({ kind, size, place }))

/** A stored place viewed last as one a tile can keep; null for a position, which has no id. */
export const asSavedPlace = (
  place: Omit<SavedPlace, 'id' | 'admin1' | 'country'> & { id: number | null }
): SavedPlace | null =>
  place.id === null
    ? null
    : {
        id: place.id,
        names: place.names,
        admin1: null,
        country: null,
        latitude: place.latitude,
        longitude: place.longitude
      }

const known = (value: number | null): value is number => value !== null && Number.isFinite(value)

/** The lowest and the highest of the values that are known; null without any. */
export function rangeOf(values: readonly (number | null)[]): { min: number; max: number } | null {
  const some = values.filter(known)
  return some.length === 0 ? null : { min: Math.min(...some), max: Math.max(...some) }
}
export function totalOf(values: readonly (number | null)[]): number | null {
  const some = values.filter(known)
  return some.length === 0 ? null : some.reduce((total, value) => total + value, 0)
}

const round = (value: number) => Math.round(value * 10) / 10

/**
 * An SVG path through values, each in the middle of its step, in a box of
 * 100 × 100 to be stretched to its place. A missing value breaks the line.
 */
export function linePath(
  values: readonly (number | null)[],
  { min, max }: { min: number; max: number }
): string {
  const span = max - min || 1
  let pen = 'M'
  return values
    .map((value, i) => {
      const from = pen
      pen = known(value) ? 'L' : 'M'
      if (!known(value)) return ''
      const x = round(((i + 0.5) / values.length) * 100)
      return `${from}${x} ${round(100 - ((value - min) / span) * 100)}`
    })
    .join('')
}
