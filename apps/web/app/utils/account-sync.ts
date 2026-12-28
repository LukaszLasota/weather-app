import {
  type AccountData,
  type AccountSettings,
  type SavedPlace,
  mergePlaces,
  mergeSettings
} from '@weatherhub/shared'

// The rules for keeping this browser's places and settings the same as the
// account's. No storage and no requests here: see stores/account-sync.ts.

/** What can change in the browser. */
export interface Content {
  places: SavedPlace[]
  settings: AccountSettings
}

/** What the account has. Its dashboard is not read here yet. */
export type Remote = Omit<AccountData, 'dashboard'>

/** What the browser and the account last had in common. */
export interface Shared {
  version: number
  places: SavedPlace[]
  settings: AccountSettings | null
}

/** A save on its way: it changes `version`, and nothing else is sent until its fate is known. */
export interface Save extends Content {
  saveId: string
  version: number
}

/** What the browser remembers about the account besides the places and settings themselves. */
export interface Copy {
  shared: Shared
  sent: Save | null
}

/** A guest signing in: everything in the browser is new to the account. */
export const NOTHING_SHARED: Shared = { version: 0, places: [], settings: null }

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

/** Whether the browser holds something the account is not known to have. */
export const isUnsaved = (copy: Copy, local: Content) =>
  copy.sent !== null || !sameContent(local, copy.shared)

/** The save went through: what was sent is common now, whatever has changed here since. */
export function confirm(copy: Copy, saveId: string, version: number): Copy {
  if (copy.sent?.saveId !== saveId) return copy
  const { places, settings } = copy.sent
  return { shared: { version, places, settings }, sent: null }
}

/**
 * Takes in what the account has. First the fate of a save without an answer
 * is settled, or its places would look like new ones here; only then the two
 * lists are joined, and the account's becomes the common one.
 */
export function receive(
  copy: Copy,
  local: Content,
  remote: Remote
): { copy: Copy; local: Content; added: number; dropped: SavedPlace[] } {
  let { shared, sent } = copy
  if (remote.version < shared.version) {
    // The account came back from a backup: what was common is not any more.
    shared = NOTHING_SHARED
    sent = null
  } else if (sent && remote.saves.includes(sent.saveId)) {
    shared = { version: sent.version + 1, places: sent.places, settings: sent.settings }
    sent = null
  } else if (sent && remote.version > sent.version) {
    // Another save took its version, so this one can never go through.
    sent = null
  }
  const { places, dropped } = mergePlaces(shared.places, local.places, remote.places)
  const settings = mergeSettings(shared.settings, local.settings, remote.settings)
  const there = new Set(remote.places.map(({ id }) => id))
  return {
    copy: {
      shared: { version: remote.version, places: remote.places, settings: remote.settings },
      sent
    },
    local: { places, settings },
    added: places.filter(({ id }) => !there.has(id)).length,
    dropped
  }
}

/**
 * The save to send next, or null when there is nothing to. One without an
 * answer goes first and unchanged: under the same id it cannot count twice.
 */
export function nextSave(copy: Copy, local: Content, newId: () => string): Save | null {
  if (copy.sent) return copy.sent
  if (sameContent(local, copy.shared)) return null
  return { saveId: newId(), version: copy.shared.version, ...local }
}
