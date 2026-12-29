import { computed } from 'vue'
import { usePlacesStore } from '~/stores/places'
import { placePath } from '~/utils/place-path'
import { usePlaceName } from './usePlaceName'

/**
 * A link to one page of the place viewed last; null before any was. `page`
 * makes its address from that of the place. A position is "My location" or
 * its coordinates, and a place goes by the name it has here: a link is not
 * worth a request for one in the other language.
 */
export function useLastPlaceLink(page: (placeAddress: string) => string) {
  const { locale } = useI18n()
  const places = usePlacesStore()
  const name = usePlaceName(
    () => places.lastPlace,
    () => false
  )
  return computed(() => {
    const slug = places.lastPlace?.slug
    return slug ? { name: name.value, to: page(placePath(locale.value, slug)) } : null
  })
}
