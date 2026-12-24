// No schemas here: the web app takes these functions as values.

/** Places on the "my places" list, in the browser and in an account alike. */
export const MAX_SAVED_PLACES = 20

/** A place's name in the languages it has been seen in; one at least. */
export interface SavedPlaceNames {
  pl?: string | undefined
  en?: string | undefined
}

export interface SavedPlaceData {
  /** GeoNames id. */
  id: number
  names: SavedPlaceNames
  admin1: string | null
  country: string | null
  latitude: number
  longitude: number
}

/**
 * One value changed in two copies since they were last the same. The copy in
 * this browser counts when it was the one to change; without a common copy
 * (the first sign-in here) the account's does.
 */
function pick<T>(base: T | undefined, local: T, remote: T): T {
  return base !== undefined && local !== base ? local : remote
}

function mergePlace(
  base: SavedPlaceData | undefined,
  local: SavedPlaceData,
  remote: SavedPlaceData
): SavedPlaceData {
  const names: SavedPlaceNames = {}
  for (const lang of ['pl', 'en'] as const) {
    // A name is only ever learnt: one that a copy lacks was not removed there.
    const name =
      local.names[lang] && remote.names[lang]
        ? pick(base?.names[lang], local.names[lang], remote.names[lang])
        : (local.names[lang] ?? remote.names[lang])
    if (name) names[lang] = name
  }
  // The coordinates move together, or a place could end up between two spots.
  const moved =
    base !== undefined && (local.latitude !== base.latitude || local.longitude !== base.longitude)
  const { latitude, longitude } = moved ? local : remote
  return {
    id: remote.id,
    names,
    admin1: pick(base?.admin1, local.admin1, remote.admin1),
    country: pick(base?.country, local.country, remote.country),
    latitude,
    longitude
  }
}

/**
 * Joins the list in this browser with the account's. `base` is what the two
 * last had in common, empty for a guest signing in: a place missing from one
 * copy was removed there when `base` has it, and added to the other when not.
 * The account's order comes first. Places over the limit are `dropped`, the
 * ones added here before the account's, so the visitor can be told.
 */
export function mergePlaces(
  base: readonly SavedPlaceData[],
  local: readonly SavedPlaceData[],
  remote: readonly SavedPlaceData[]
): { places: SavedPlaceData[]; dropped: SavedPlaceData[] } {
  const byId = (places: readonly SavedPlaceData[]) =>
    new Map(places.map((place) => [place.id, place]))
  const [before, here, there] = [byId(base), byId(local), byId(remote)]
  const merged: SavedPlaceData[] = []
  for (const [id, place] of there) {
    const mine = here.get(id)
    if (mine) merged.push(mergePlace(before.get(id), mine, place))
    else if (!before.has(id)) merged.push(place)
  }
  for (const [id, place] of here) {
    if (!there.has(id) && !before.has(id)) merged.push(place)
  }
  return {
    places: merged.slice(0, MAX_SAVED_PLACES),
    dropped: merged.slice(MAX_SAVED_PLACES)
  }
}

/**
 * Joins the settings field by field: one changed here since `base` counts,
 * any other is the account's. An account without settings takes these.
 */
export function mergeSettings<T extends object>(base: T | null, local: T, remote: T | null): T {
  if (!remote) return { ...local }
  const merged = { ...remote }
  for (const key of Object.keys(remote) as (keyof T)[]) {
    merged[key] = pick(base?.[key], local[key], remote[key])
  }
  return merged
}
