import {
  type AccountData,
  type AccountSettings,
  type SavedPlace,
  mergePlace,
  mergePlaces,
  mergeSettings,
  tileKey
} from '@weatherhub/shared'
import type { Layout } from '~/stores/dashboard'

// The rules for keeping this browser's places, settings and dashboard the same
// as the account's. No storage and no requests here: see stores/account-sync.ts.

/** What can change in the browser. */
export interface Content {
  places: SavedPlace[]
  settings: AccountSettings
  dashboard: Layout
}

/** What the account has. No dashboard, not even null: the API is from before release 2.5.0. */
export type Remote = Omit<AccountData, 'dashboard'> & { dashboard?: Layout }

/** What the browser and the account last had in common. */
export interface Shared {
  version: number
  places: SavedPlace[]
  settings: AccountSettings | null
  dashboard: Layout
}

/** A save on its way: it changes `version`, and nothing else is sent until its fate is known. */
export interface Save extends Omit<Content, 'dashboard'> {
  saveId: string
  version: number
  /** Only a changed one; without it the account keeps what it has. */
  dashboard?: Layout
}

/** What the browser remembers about the account besides the places and settings themselves. */
export interface Copy {
  shared: Shared
  sent: Save | null
}

/** A guest signing in: everything in the browser is new to the account. */
export const NOTHING_SHARED: Shared = { version: 0, places: [], settings: null, dashboard: null }

/** The same whatever the order of the keys, which JSON and the API may change. */
const placeKey = (place: SavedPlace) => [
  place.id,
  place.names.pl ?? null,
  place.names.en ?? null,
  place.admin1,
  place.country,
  place.latitude,
  place.longitude
]
const contentKey = ({ places, settings }: Pick<Shared, 'places' | 'settings'>) =>
  JSON.stringify([
    places.map(placeKey),
    settings && [settings.temperatureUnit, settings.windUnit, settings.theme]
  ])
export const sameContent = (
  a: Pick<Shared, 'places' | 'settings'>,
  b: Pick<Shared, 'places' | 'settings'>
) => contentKey(a) === contentKey(b)
export const samePlaces = (a: Shared['places'], b: Shared['places']) =>
  sameContent({ places: a, settings: null }, { places: b, settings: null })

const layoutKey = (layout: Layout) =>
  JSON.stringify(layout?.map(({ kind, size, place }) => [kind, size, placeKey(place)]) ?? null)
export const sameLayout = (a: Layout, b: Layout) => layoutKey(a) === layoutKey(b)

/** A layout the account is not known to have. None here is no news: nothing takes a dashboard back. */
const isNewLayout = (local: Layout, shared: Layout) => local !== null && !sameLayout(local, shared)

/** Whether the browser holds something the account is not known to have. */
export const isUnsaved = (copy: Copy, local: Content) =>
  copy.sent !== null ||
  !sameContent(local, copy.shared) ||
  isNewLayout(local.dashboard, copy.shared.dashboard)

/** The tiles, their order and sizes: a name learnt for a place makes no other layout. */
const sameTiles = (a: Layout, b: Layout) => {
  const key = (layout: Layout) => JSON.stringify(layout?.map((tile) => [tileKey(tile), tile.size]))
  return key(a) === key(b)
}

/**
 * Whether the account has to be read before the layout goes to it: with no
 * common one, the account's would count, if it has any, and what has only been
 * learnt of a place must not bring back an older layout. The version does not
 * tell: a tab from before release 2.5.0 takes in a new one without the layout.
 */
export const mustReadFirst = ({ shared }: Copy, { dashboard }: Content) =>
  isNewLayout(dashboard, shared.dashboard) &&
  (shared.dashboard === null || sameTiles(dashboard, shared.dashboard))

/**
 * One of the two layouts, whole: joined tile by tile they would make one that
 * nobody has set. A layout changed here since `base` counts, and without a
 * common one the account's does, if it has any tiles. In a `restored` account,
 * back from a backup, the one here is the newer. What either side knows of a
 * place stays. `replaced`: tiles set here gave way to the account's.
 */
export function mergeDashboards(
  base: Layout,
  local: Layout,
  remote: Layout,
  restored = false
): { tiles: Layout; replaced: boolean } {
  const ours =
    local !== null &&
    (remote === null || restored || (base ? !sameTiles(local, base) : remote.length === 0))
  const placesOf = (layout: Layout) => new Map(layout?.map(({ place }) => [place.id, place]))
  const [before, here, there] = [placesOf(base), placesOf(local), placesOf(remote)]
  const tiles = (ours ? local : remote)?.map((tile) => {
    const { id } = tile.place
    const [mine, theirs] = [here.get(id), there.get(id)]
    return mine && theirs ? { ...tile, place: mergePlace(before.get(id), mine, theirs) } : tile
  })
  const replaced = !ours && base === null && !!local?.length && !sameTiles(local, remote)
  return { tiles: tiles ?? null, replaced }
}

/** The save went through: what was sent is common now, whatever has changed here since. */
export function confirm(copy: Copy, saveId: string, version: number): Copy {
  if (copy.sent?.saveId !== saveId) return copy
  const { places, settings, dashboard = copy.shared.dashboard } = copy.sent
  return { shared: { version, places, settings, dashboard }, sent: null }
}

/**
 * Takes in what the account has. First the fate of a save without an answer
 * is settled, or its places would look like new ones here; only then the two
 * lists are joined, and the account's becomes the common one. An account that
 * says nothing of a dashboard leaves the one here as it is.
 */
export function receive(
  copy: Copy,
  local: Content,
  remote: Remote
): { copy: Copy; local: Content; added: number; dropped: SavedPlace[]; replaced: boolean } {
  let { shared, sent } = copy
  const restored = remote.version < shared.version
  if (restored) {
    // The account came back from a backup: what was common is not any more.
    shared = NOTHING_SHARED
    sent = null
  } else if (sent && remote.saves.includes(sent.saveId)) {
    shared = confirm(copy, sent.saveId, sent.version + 1).shared
    sent = null
  } else if (sent && remote.version > sent.version) {
    // Another save took its version, so this one can never go through.
    sent = null
  }
  const { places, dropped } = mergePlaces(shared.places, local.places, remote.places)
  const settings = mergeSettings(shared.settings, local.settings, remote.settings)
  const { tiles, replaced } =
    remote.dashboard === undefined
      ? { tiles: local.dashboard, replaced: false }
      : mergeDashboards(shared.dashboard, local.dashboard, remote.dashboard, restored)
  const there = new Set(remote.places.map(({ id }) => id))
  return {
    copy: {
      shared: {
        version: remote.version,
        places: remote.places,
        settings: remote.settings,
        dashboard: remote.dashboard === undefined ? copy.shared.dashboard : remote.dashboard
      },
      sent
    },
    local: { places, settings, dashboard: tiles },
    added: places.filter(({ id }) => !there.has(id)).length,
    dropped,
    replaced
  }
}

/**
 * The save to send next, or null when there is nothing to. One without an
 * answer goes first and unchanged: under the same id it cannot count twice.
 *
 * The layout goes along only when it has changed here. The one in the account
 * may be newer than the copy: a tab opened before release 2.5.0 takes in a
 * new version without it. And with `noDashboard`, when the API does not keep
 * one (it was rolled back), it never does: taken for saved, it would be lost.
 */
export function nextSave(
  copy: Copy,
  local: Content,
  newId: () => string,
  noDashboard = false
): Save | null {
  if (copy.sent) {
    const { dashboard, ...rest } = copy.sent
    return noDashboard && dashboard !== undefined ? rest : copy.sent
  }
  const { places, settings, dashboard } = local
  const changed = !noDashboard && isNewLayout(dashboard, copy.shared.dashboard)
  if (!changed && sameContent(local, copy.shared)) return null
  const { version } = copy.shared
  return { saveId: newId(), version, places, settings, ...(changed ? { dashboard } : {}) }
}
