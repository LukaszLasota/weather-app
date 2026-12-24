import { MAX_SAVED_PLACES, type PlaceNames, type SavedPlace } from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { usePersisted, usePersistedRef } from '~/composables/usePersistedRef'
import { parsePlaceSlug } from '~/utils/place-slug'

export type PlaceLanguage = 'pl' | 'en'

/**
 * The place viewed last: the "Forecast" link and the start page's "Now" card
 * when no place is saved. A position has no id and no names.
 */
export interface LastPlace {
  slug: string
  id: number | null
  names: PlaceNames
  latitude: number
  longitude: number
  /** Kept for a position that is not "my location": picked on the map, or opened from a link. */
  own?: false
}

export const PLACES_KEY = 'weatherhub:places:v1'
// v1 kept one name in the language of the visit and no coordinates.
export const LAST_PLACE_KEY = 'weatherhub:last-place:v2'

const LANGUAGES: readonly PlaceLanguage[] = ['pl', 'en']

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const textOrNull = (value: unknown) => value === null || typeof value === 'string'
const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const inRange = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

/** Only the known languages, and only real names, are kept. */
function names(value: unknown): PlaceNames | null {
  if (!isObject(value)) return null
  const kept: PlaceNames = {}
  for (const lang of LANGUAGES) if (isText(value[lang])) kept[lang] = value[lang]
  return kept
}

function savedPlace(value: unknown): SavedPlace | null {
  if (!isObject(value)) return null
  const kept = names(value.names)
  if (
    !isId(value.id) ||
    !kept ||
    Object.keys(kept).length === 0 ||
    !textOrNull(value.admin1) ||
    !textOrNull(value.country) ||
    !inRange(value.latitude, 90) ||
    !inRange(value.longitude, 180)
  ) {
    return null
  }
  return {
    id: value.id,
    names: kept,
    admin1: value.admin1 as string | null,
    country: value.country as string | null,
    latitude: value.latitude,
    longitude: value.longitude
  }
}

/** What is usable of a stored list: valid entries, each id once, at most 20. */
export function readPlaces(value: unknown): SavedPlace[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<number>()
  const places: SavedPlace[] = []
  for (const entry of value) {
    const place = savedPlace(entry)
    if (!place || seen.has(place.id)) continue
    seen.add(place.id)
    places.push(place)
    if (places.length === MAX_SAVED_PLACES) break
  }
  return places
}

export function readLastPlace(value: unknown): LastPlace | null {
  if (!isObject(value)) return null
  const kept = names(value.names)
  // The address must lead back to the same place: its id, or a position.
  const address = isText(value.slug) ? parsePlaceSlug(value.slug) : null
  const fits =
    address !== null &&
    (value.id === null
      ? address.kind === 'coords' &&
        address.lat === value.latitude &&
        address.lon === value.longitude
      : isId(value.id) && address.kind === 'id' && address.id === value.id)
  if (
    !fits ||
    !kept ||
    // A place by id is shown by name: it needs one.
    (value.id !== null && Object.keys(kept).length === 0) ||
    !inRange(value.latitude, 90) ||
    !inRange(value.longitude, 180)
  ) {
    return null
  }
  return {
    slug: value.slug as string,
    id: value.id as number | null,
    names: kept,
    latitude: value.latitude,
    longitude: value.longitude,
    ...(value.id === null && value.own === false ? { own: false } : {})
  }
}

const anything = (value: unknown): value is unknown => (void value, true)

/** "My places" and the place viewed last, kept in localStorage and synced across tabs. */
export const usePlacesStore = defineStore('places', () => {
  // Stored as found and read leniently: one bad entry must not cost the rest.
  // Read again before each change: a tab that missed another's must not write
  // back a place removed there, which would then count as added to an account.
  const { state: storedPlaces, reread } = usePersisted<unknown>(PLACES_KEY, [], anything)
  const storedLast = usePersistedRef<unknown>(LAST_PLACE_KEY, null, anything)

  // The old format of the last place (one name, no position) is not read.
  if (import.meta.client) {
    try {
      localStorage.removeItem('weatherhub:last-place:v1')
    } catch {
      // Storage off: nothing was kept there either.
    }
  }

  const places = computed(() => readPlaces(storedPlaces.value))
  const lastPlace = computed(() => readLastPlace(storedLast.value))

  const has = (id: number) => places.value.some((place) => place.id === id)

  function add(place: SavedPlace): 'added' | 'exists' | 'full' {
    reread()
    if (has(place.id)) return 'exists'
    if (places.value.length >= MAX_SAVED_PLACES) return 'full'
    storedPlaces.value = [...places.value, place]
    return 'added'
  }

  function remove(id: number) {
    reread()
    storedPlaces.value = places.value.filter((place) => place.id !== id)
  }

  /** A name learnt in another language, for the saved place and the last one. */
  function setName(id: number, lang: PlaceLanguage, name: string) {
    if (!isText(name)) return
    reread()
    if (has(id)) {
      storedPlaces.value = places.value.map((place) =>
        place.id === id ? { ...place, names: { ...place.names, [lang]: name } } : place
      )
    }
    const last = lastPlace.value
    if (last && last.id === id)
      storedLast.value = { ...last, names: { ...last.names, [lang]: name } }
  }

  /** Where "my location" last led in this visit. */
  const ownPosition = ref<string | null>(null)
  const setOwnPosition = (slug: string) => {
    ownPosition.value = slug
  }

  /** Whether a position's address is the visitor's own, not a point from the map or a link. */
  function isOwnPosition(slug: string): boolean {
    if (ownPosition.value === slug) return true
    const last = lastPlace.value
    return last?.slug === slug && last.id === null && last.own !== false
  }

  /**
   * Called when a place page has loaded; keeps names learnt in the other
   * language, and moves a saved place to where it is now.
   */
  function remember(place: {
    slug: string
    id: number | null
    lang: PlaceLanguage
    name: string
    latitude: number
    longitude: number
  }) {
    const last = lastPlace.value
    const known = place.id !== null && last?.id === place.id ? last.names : {}
    storedLast.value = {
      slug: place.slug,
      id: place.id,
      names: place.id === null ? {} : { ...known, [place.lang]: place.name },
      latitude: place.latitude,
      longitude: place.longitude,
      ...(place.id === null && !isOwnPosition(place.slug) ? { own: false } : {})
    } satisfies LastPlace
    if (place.id === null) return
    setName(place.id, place.lang, place.name)
    const { latitude, longitude } = place
    const kept = places.value.find((saved) => saved.id === place.id)
    if (!kept || (kept.latitude === latitude && kept.longitude === longitude)) return
    storedPlaces.value = places.value.map((saved) =>
      saved === kept ? { ...saved, latitude, longitude } : saved
    )
  }

  /** The whole list, as an account has it. */
  const replace = (list: SavedPlace[]) => {
    storedPlaces.value = list
  }

  /** Nothing of the person stays: for signing out. */
  function clear() {
    storedPlaces.value = []
    storedLast.value = null
    ownPosition.value = null
  }

  return {
    places,
    reread,
    replace,
    clear,
    lastPlace,
    has,
    add,
    remove,
    setName,
    remember,
    setOwnPosition,
    isOwnPosition
  }
})
