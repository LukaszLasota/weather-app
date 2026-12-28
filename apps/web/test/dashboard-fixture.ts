import type { DashboardTile, SavedPlace, TileKind, TileSize } from '@weatherhub/shared'

export const placeFixture = (id: number, names: SavedPlace['names'] = { pl: `Miejsce ${id}` }) => ({
  id,
  names,
  admin1: null,
  country: 'Polska',
  latitude: 50,
  longitude: 20
})

export const tileFixture = (
  kind: TileKind,
  id = 1,
  size: TileSize = 'small',
  names?: SavedPlace['names']
): DashboardTile => ({ kind, size, place: placeFixture(id, names) })
