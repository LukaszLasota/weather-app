import type { Place } from '@weatherhub/shared'
import { computed, onMounted, watch } from 'vue'
import { usePlacesStore, type PlaceLanguage, type PlaceNames } from '~/stores/places'
import { ApiFailure, apiGet } from '~/utils/api'

// Names come from the same per-address quota of new places as forecasts, so
// they wait: each card asks only once its forecast has settled, one lookup at
// a time, and after a 429 the rest of the queue waits as long as the API
// says (else a minute). A name asked for (or waiting its turn) is not asked
// for again in this page; a failed one may be asked for again on the next
// change of place or language.
const asked = new Set<string>()
let queue: Promise<void> = Promise.resolve()
/** Until when (ms) no name is asked for, after a 429. */
let pausedUntil = 0
/** The longest pause kept, whatever the API says (5 minutes). */
const MAX_PAUSE_MS = 5 * 60_000
/** Changes when the queue is dropped, so lookups still waiting give up. */
let generation = 0

/** Forgets which names were asked for, any pause and any waiting lookup (tests). */
export function clearAskedNames() {
  asked.clear()
  queue = Promise.resolve()
  pausedUntil = 0
  generation++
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

  /** The place is still saved or viewed last, so its name is still wanted. */
  const wanted = (id: number) => places.has(id) || places.lastPlace?.id === id
  /** The name learnt meanwhile (from another card or tab). */
  const known = (id: number, want: PlaceLanguage) =>
    (places.places.find((p) => p.id === id)?.names ??
      (places.lastPlace?.id === id ? places.lastPlace.names : {}))[want]

  async function ask(id: number, want: PlaceLanguage, key: string, mine: number) {
    const wait = pausedUntil - Date.now()
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    if (mine !== generation) return
    // Removed while waiting: no request; added back later, it asks again.
    if (!wanted(id)) {
      asked.delete(key)
      return
    }
    if (known(id, want)) return
    try {
      const body = await apiGet<Place>(`/api/places/${id}`, { lang: want })
      if (mine !== generation) return
      if (typeof body?.name === 'string') places.setName(id, want, body.name)
      // Kept only for a place still saved or viewed last: one removed
      // meanwhile and added again must be able to ask once more.
      if (!wanted(id)) asked.delete(key)
      else if (typeof body?.name !== 'string') asked.delete(key)
    } catch (error) {
      if (mine !== generation) return
      asked.delete(key)
      if (error instanceof ApiFailure && error.kind === 'rate_limited')
        pausedUntil = Date.now() + Math.min((error.retryAfterSeconds ?? 60) * 1000, MAX_PAUSE_MS)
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
    const mine = generation
    queue = queue.then(() => ask(id, want, key, mine))
  }

  onMounted(() => {
    lookUp()
    watch([() => place()?.id, lang, ready], lookUp)
  })

  return name
}
