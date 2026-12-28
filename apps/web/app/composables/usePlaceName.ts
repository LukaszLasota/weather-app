import type { Place } from '@weatherhub/shared'
import { computed, onMounted, watch } from 'vue'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore, type LastPlace } from '~/stores/places'
import { ApiFailure, apiGet } from '~/utils/api'
import type { PlaceLanguage } from '~/utils/stored-place'
import { formatCoordinates } from '~/utils/units'

// Names come from the same per-address quota of new places as forecasts, so
// they wait: each card asks only once its forecast has settled, one lookup at
// a time, and after a 429 the rest of the queue waits as long as the API
// says (else a minute). A name is in `asked` while its lookup waits or runs,
// so two cards showing one place ask once; a name learnt is kept with the
// place, so nobody asks again, and a failed one may be asked for again on
// the next change of place or language.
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
 * which is then kept. A position has no name to ask for: it is "My location",
 * or its coordinates when it is not the visitor's own.
 * `ready` holds the lookup back (until the card's own forecast has settled).
 */
export function usePlaceName(
  place: () => Omit<LastPlace, 'slug'> | null,
  ready: () => boolean = () => true
) {
  const { t, locale } = useI18n()
  const { tag } = useFormat()
  const places = usePlacesStore()
  const dashboard = useDashboardStore()
  const lang = computed<PlaceLanguage>(() => (locale.value === 'pl' ? 'pl' : 'en'))

  const name = computed(() => {
    const p = place()
    if (!p) return ''
    if (p.id === null)
      return p.own === false
        ? formatCoordinates(p.latitude, p.longitude, tag.value)
        : t('place.myLocation')
    return p.names[lang.value] ?? p.names.pl ?? p.names.en ?? ''
  })

  /** The place wherever it is kept: saved, viewed last, on the dashboard. */
  const copies = (id: number) =>
    [
      places.places.find((saved) => saved.id === id),
      places.lastPlace?.id === id ? places.lastPlace : null,
      dashboard.placeOf(id)
    ].filter((copy) => !!copy)

  async function ask(id: number, want: PlaceLanguage, mine: number) {
    const wait = pausedUntil - Date.now()
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    if (mine !== generation) return
    // Removed while waiting, or learnt meanwhile (from another card or tab): no request.
    const kept = copies(id)
    if (kept.every(({ names }) => names[want])) return
    // Known where the place was kept in the other language: no request either.
    const known = kept.find(({ names }) => names[want])?.names[want]
    if (known) return places.setName(id, want, known)
    try {
      const body = await apiGet<Place>(`/api/places/${id}`, { lang: want })
      if (mine !== generation) return
      if (typeof body?.name === 'string') places.setName(id, want, body.name)
    } catch (error) {
      if (mine !== generation) return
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
    queue = queue
      .then(() => ask(id, want, mine))
      // One broken lookup must not stop the ones after it.
      .catch(() => {})
      .finally(() => {
        if (mine === generation) asked.delete(key)
      })
  }

  onMounted(() => {
    lookUp()
    watch([() => place()?.id, lang, ready], lookUp)
  })

  return name
}
