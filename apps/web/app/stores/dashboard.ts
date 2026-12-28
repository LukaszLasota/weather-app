import {
  type DashboardTile,
  MAX_TILES,
  type SavedPlace,
  TILE_KINDS,
  TILE_SIZES,
  type TileSize,
  tileKey
} from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { usePersisted } from '~/composables/usePersistedRef'
import { isObject, readPlace } from '~/utils/stored-place'

export const DASHBOARD_KEY = 'weatherhub:dashboard:v1'

/** The tiles in their order; null when no one has made a dashboard, which is not an empty one. */
export type Layout = DashboardTile[] | null

/** A tile taken off, and where it was. */
export interface RemovedTile {
  tile: DashboardTile
  index: number
}

interface Stored {
  /** The account it belongs to, null for a guest's. */
  owner: string | null
  tiles: Layout
  /**
   * What this browser and the account last had in common. Kept here and not
   * with the rest of the common copy: a tab opened before release 2.5.0
   * writes that one back without the fields it does not know.
   */
  shared: Layout
}
const NOTHING: Stored = { owner: null, tiles: null, shared: null }

/** What is usable of a stored layout: valid tiles, each once, at most 12. */
export function readDashboard(value: unknown): Layout {
  if (!Array.isArray(value)) return null
  const tiles = new Map<string, DashboardTile>()
  for (const entry of value) {
    if (tiles.size === MAX_TILES) break
    if (!isObject(entry)) continue
    const kind = TILE_KINDS.find((known) => known === entry.kind)
    const size = TILE_SIZES.find((known) => known === entry.size)
    const place = readPlace(entry.place)
    if (!kind || !size || !place) continue
    const tile = { kind, size, place }
    if (!tiles.has(tileKey(tile))) tiles.set(tileKey(tile), tile)
  }
  return [...tiles.values()]
}

function readStored(value: unknown): Stored {
  if (!isObject(value)) return NOTHING
  const { owner } = value
  if (owner !== null && typeof owner !== 'string') return NOTHING
  return { owner, tiles: readDashboard(value.tiles), shared: readDashboard(value.shared) }
}

/** Every tile of a place has all that any of them knows of it. */
function onePlaceEach(tiles: DashboardTile[]): DashboardTile[] {
  const places = new Map<number, SavedPlace>()
  for (const { place } of tiles) {
    const known = places.get(place.id)
    const names = { ...place.names, ...known?.names }
    places.set(place.id, { ...(known ?? place), names })
  }
  return tiles.map((tile) => ({ ...tile, place: places.get(tile.place.id)! }))
}

const anything = (value: unknown): value is unknown => (void value, true)

/** The dashboard, kept in localStorage and synced across tabs. */
export const useDashboardStore = defineStore('dashboard', () => {
  // Read again before each change, like the list of places.
  const { state, reread } = usePersisted<unknown>(DASHBOARD_KEY, null, anything)
  /** Who is signed in here; the account store says. */
  const user = ref<string | null>(null)

  const stored = computed(() => readStored(state.value))
  // A tab opened before release 2.5.0 signs people out and in, and leaves the
  // layout here. So one that is someone else's does not count; a guest's
  // belongs to whoever signs in.
  const mine = computed(() => {
    const { owner } = stored.value
    return owner === null || owner === user.value ? stored.value : NOTHING
  })
  const tiles = computed(() => mine.value.tiles)
  const shared = computed(() => mine.value.shared)

  /** The layout as an account has it, and what is common with the account now. */
  function replace(next: Layout, common: Layout) {
    const value: Stored = { owner: user.value, tiles: next, shared: common }
    if (!next && !common) clear()
    else if (JSON.stringify(value) !== JSON.stringify(stored.value)) state.value = value
  }
  const put = (next: DashboardTile[]) => replace(onePlaceEach(next), shared.value)
  const setShared = (common: Layout) => replace(tiles.value, common)

  /** Nothing of the person stays: for signing out. */
  function clear() {
    if (state.value !== null) state.value = null
  }

  /**
   * Makes a guest's layout the property of whoever has signed in, and throws
   * out one left by someone else. Call it inside `locked`, once it is known
   * who is signed in.
   */
  function claim() {
    reread()
    const { owner } = stored.value
    if (owner === user.value) return
    if (owner === null) replace(tiles.value, null)
    else clear()
  }

  const indexOf = (key: string) => (tiles.value ?? []).findIndex((tile) => tileKey(tile) === key)
  const has = (tile: DashboardTile) => indexOf(tileKey(tile)) !== -1

  /** The first layout, unless another tab has just made one. */
  function begin(first: DashboardTile[]) {
    reread()
    if (!tiles.value?.length) put(first)
  }

  function add(tile: DashboardTile): 'added' | 'exists' | 'full' {
    reread()
    const list = tiles.value ?? []
    if (has(tile)) return 'exists'
    if (list.length >= MAX_TILES) return 'full'
    put([...list, tile])
    return 'added'
  }

  /** Puts another tile in the place of one. */
  function change(key: string, tile: DashboardTile): 'changed' | 'exists' | 'missing' {
    reread()
    const index = indexOf(key)
    if (index === -1) return 'missing'
    if (tileKey(tile) !== key && has(tile)) return 'exists'
    put(tiles.value!.with(index, tile))
    return 'changed'
  }

  /** Moves a tile to a place counted from 0; past an end it stops there. */
  function move(key: string, to: number) {
    reread()
    const index = indexOf(key)
    if (index === -1) return
    const list = [...tiles.value!]
    const [tile] = list.splice(index, 1)
    list.splice(Math.max(0, to), 0, tile!)
    put(list)
  }

  function resize(key: string, size: TileSize) {
    reread()
    const index = indexOf(key)
    if (index !== -1) put(tiles.value!.with(index, { ...tiles.value![index]!, size }))
  }

  function remove(key: string): RemovedTile | null {
    reread()
    const index = indexOf(key)
    if (index === -1) return null
    const tile = tiles.value![index]!
    put(tiles.value!.toSpliced(index, 1))
    return { tile, index }
  }

  /** Puts a removed tile back; not when it is there again, or its place is taken. */
  function restore({ tile, index }: RemovedTile): boolean {
    reread()
    // null: the dashboard it was on has gone, with the person signing out.
    if (!tiles.value || has(tile) || tiles.value.length >= MAX_TILES) return false
    put(tiles.value.toSpliced(index, 0, tile))
    return true
  }

  /** The place as its tiles have it. */
  const placeOf = (id: number): SavedPlace | null =>
    tiles.value?.find(({ place }) => place.id === id)?.place ?? null

  /** What has been learnt about a place, for every tile that shows it. */
  function learn(id: number, news: Partial<Pick<SavedPlace, 'names' | 'latitude' | 'longitude'>>) {
    reread()
    if (!placeOf(id)) return
    const known = (place: SavedPlace) => ({
      ...place,
      ...news,
      names: { ...place.names, ...news.names }
    })
    put(
      tiles.value!.map((tile) =>
        tile.place.id === id ? { ...tile, place: known(tile.place) } : tile
      )
    )
  }

  return {
    user,
    tiles,
    shared,
    reread,
    replace,
    setShared,
    clear,
    claim,
    begin,
    add,
    change,
    move,
    resize,
    remove,
    restore,
    placeOf,
    learn
  }
})
