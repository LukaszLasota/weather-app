import type { Place } from '@weatherhub/shared'
import { computed, onMounted, watch } from 'vue'
import { usePlacesStore, type PlaceLanguage, type PlaceNames } from '~/stores/places'
import { ApiFailure, apiGet } from '~/utils/api'

// Names come from the same per-address quota of new places as forecasts, so
// they wait: each card asks only once its forecast has settled, one lookup at
// a time, and none while the API says "too many" (its wait, else a minute).
// A name asked for (or being asked for) is not asked for again in this page;
// a failed one may be asked for again on the next change of place or language.
const asked = new Set<string>()
let queue: Promise<void> = Promise.resolve()
/** Until when (ms) no name is asked for, after a 429. */
let pausedUntil = 0

/** Forgets which names were asked for, and any pause (tests). */
export function clearAskedNames() {
  asked.clear()
  queue = Promise.resolve()
  pausedUntil = 0
}

/**
 * A kept place's name in the page's language. A place saved in the other
 * language shows that name until `/api/places/:id?lang=` gives this one,
 * which is then kept. A position ("my location") has no name to ask for.
 * `ready` holds the lookup back (until the card's own forecast has settled).
 */
export function usePlaceName(
  place: () => { id: number | null; names: PlaceNames } | null,
  ready: () => boolean = () => true
) {
  const { t, locale } = useI18n()
  const places = usePlacesStore()
  const lang = computed<PlaceLanguage>(() => (locale.value === 'pl' ? 'pl' : 'en'))

  const name = computed(() => {
    const p = place()
    if (!p) return ''
    if (p.id === null) return t('place.myLocation')
    return p.names[lang.value] ?? p.names.pl ?? p.names.en ?? ''
  })

  async function ask(id: number, want: PlaceLanguage, key: string) {
    if (Date.now() < pausedUntil) {
      asked.delete(key)
      return
    }
    try {
      const body = await apiGet<Place>(`/api/places/${id}`, { lang: want })
      if (typeof body?.name === 'string') places.setName(id, want, body.name)
      // Kept only for a place still saved or viewed last: one removed
      // meanwhile and added again must be able to ask once more.
      if (!places.has(id) && places.lastPlace?.id !== id) asked.delete(key)
      else if (typeof body?.name !== 'string') asked.delete(key)
    } catch (error) {
      asked.delete(key)
      if (error instanceof ApiFailure && error.kind === 'rate_limited')
        pausedUntil = Date.now() + (error.retryAfterSeconds ?? 60) * 1000
    }
  }

  function lookUp() {
    const p = place()
    const want = lang.value
    if (!ready() || !p || p.id === null || p.names[want]) return
    const key = `${p.id}:${want}`
    if (asked.has(key)) return
    asked.add(key)
    const id = p.id
    queue = queue.then(() => ask(id, want, key))
  }

  onMounted(() => {
    lookUp()
    watch([() => place()?.id, lang, ready], lookUp)
  })

  return name
}
