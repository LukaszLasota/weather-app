import { MAP_CITIES } from '@weatherhub/shared'
import { usePlacesStore } from '~/stores/places'
import { parsePlaceSlug } from '~/utils/place-slug'
import type { Coordinates } from './useForecast'

/**
 * Where the place of a page address is, when that is known without asking the
 * API: a position says so itself, the map's cities come with the app, and the
 * places saved or viewed last are in this browser. Null for any other.
 */
export function useKnownPoint() {
  const places = usePlacesStore()
  return (slug: string): Coordinates | null => {
    const target = parsePlaceSlug(slug)
    if (!target) return null
    if (target.kind === 'coords') return { latitude: target.lat, longitude: target.lon }
    const known = [...MAP_CITIES, ...places.places, places.lastPlace].find(
      (place) => place?.id === target.id
    )
    return known ? { latitude: known.latitude, longitude: known.longitude } : null
  }
}
