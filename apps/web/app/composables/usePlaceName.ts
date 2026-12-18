import type { Place } from '@weatherhub/shared'
import { computed, onMounted, watch } from 'vue'
import { usePlacesStore, type PlaceLanguage, type PlaceNames } from '~/stores/places'
import { apiGet } from '~/utils/api'

// Each missing name is asked for once per page load, success or not: a card
// shown twice, or a failing lookup, must not repeat the call.
const asked = new Set<string>()

/** Forgets which names were asked for (tests). */
export function clearAskedNames() {
  asked.clear()
}

/**
 * A kept place's name in the page's language. A place saved in the other
 * language shows that name until `/api/places/:id?lang=` gives this one,
 * which is then kept. A position ("my location") has no name to ask for.
 */
export function usePlaceName(place: () => { id: number | null; names: PlaceNames } | null) {
  const { t, locale } = useI18n()
  const places = usePlacesStore()
  const lang = computed<PlaceLanguage>(() => (locale.value === 'pl' ? 'pl' : 'en'))

  const name = computed(() => {
    const p = place()
    if (!p) return ''
    if (p.id === null) return t('place.myLocation')
    return p.names[lang.value] ?? p.names.pl ?? p.names.en ?? ''
  })

  async function lookUp() {
    const p = place()
    const want = lang.value
    if (!p || p.id === null || p.names[want]) return
    const key = `${p.id}:${want}`
    if (asked.has(key)) return
    asked.add(key)
    try {
      const body = await apiGet<Place>(`/api/places/${p.id}`, { lang: want })
      if (typeof body?.name === 'string') places.setName(p.id, want, body.name)
    } catch {
      // The other language's name stays; nothing else depends on it.
    }
  }

  onMounted(() => {
    void lookUp()
    watch([() => place()?.id, lang], () => void lookUp())
  })

  return name
}
