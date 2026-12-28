import { MAP_CITIES, type SavedPlace } from '@weatherhub/shared'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { parsePlaceSlug } from '~/utils/place-slug'
import type { Coordinates } from './useForecast'

/**
 * What is known of the place of a page address without asking the API: a
 * position says where it is itself, the map's cities come with the app, and
 * the places saved, viewed last or on the dashboard are in this browser.
 */
export function useKnownPlace() {
  const places = usePlacesStore()
  const dashboard = useDashboardStore()

  /** The place with this id, or null. */
  function byId(id: number): SavedPlace | null {
    const mine = places.places.find((place) => place.id === id) ?? dashboard.placeOf(id)
    if (mine) return mine
    const { lastPlace } = places
    if (lastPlace?.id === id) return { ...lastPlace, id, admin1: null, country: null }
    const city = MAP_CITIES.find((place) => place.id === id)
    return city ? { ...city, names: city.name, admin1: null, country: null } : null
  }

  function point(slug: string): Coordinates | null {
    const target = parsePlaceSlug(slug)
    if (!target) return null
    if (target.kind === 'coords') return { latitude: target.lat, longitude: target.lon }
    // The cities first: these are the API's own.
    const known = MAP_CITIES.find(({ id }) => id === target.id) ?? byId(target.id)
    return known && { latitude: known.latitude, longitude: known.longitude }
  }

  return { byId, point }
}
