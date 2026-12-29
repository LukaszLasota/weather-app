// No schemas here: the web app takes these functions as values.
import type { SavedPlace } from './account-data.js'
import { nearPoland } from './areas.js'
import { MAP_CITIES } from './map-cities.js'

/**
 * What a tile of the dashboard can show, in the order they are offered. An
 * account with a kind that the API does not know cannot be read: a new one
 * goes to the API a release before the pages offer it.
 */
export const TILE_KINDS = [
  'now',
  'hours',
  'days',
  'planner',
  'normal',
  'air',
  'warnings',
  'river',
  'climate'
] as const
export type TileKind = (typeof TILE_KINDS)[number]

/** One column of the grid, or two. */
export const TILE_SIZES = ['small', 'wide'] as const
export type TileSize = (typeof TILE_SIZES)[number]

/** The place is a copy, not a link to "my places": taking it off that list breaks no tile. */
export interface DashboardTile {
  kind: TileKind
  size: TileSize
  place: SavedPlace
}

/** Tells the tiles of a dashboard apart: it has one of a kind for a place. */
export const tileKey = ({ kind, place }: Pick<DashboardTile, 'kind' | 'place'>): string =>
  `${kind}:${place.id}`

const archived = new Set(MAP_CITIES.map(({ id }) => id))

/** Whether there can be anything of that kind for a place. */
export function canShow(
  kind: TileKind,
  { id, latitude, longitude }: Pick<SavedPlace, 'id' | 'latitude' | 'longitude'>
): boolean {
  if (kind === 'warnings' || kind === 'river') return nearPoland(latitude, longitude)
  return kind !== 'climate' || archived.has(id)
}
