import {
  MAX_COUNTY_POINTS,
  nearPoland,
  type CountiesResponse,
  type County,
  type MeteoWarning,
  type WarningsResponse
} from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { clockSkew, isWarnings, warningsFor } from '~/utils/warnings'
import type { Coordinates } from './useForecast'

/** How old a list gets before a page left open looks again: as old as the API lets it. */
export const WARNINGS_REFRESH_MS = 10 * 60_000
/** Asked a moment later, so that the API has surely let go of the old list. */
const REFRESH_MARGIN_MS = 2_000
/** How soon to look again without a current list: the API leaves IMGW alone for a minute. */
export const WARNINGS_RETRY_MS = 61_000
/** Such looks in a row; more would not help while the source is down. */
export const EARLY_WARNINGS_RETRIES = 3
/**
 * How often an open page sees what is due: a warning that ended, a list that
 * got old. By the clock, not one long timer, so it holds after a sleep too.
 */
export const WARNINGS_TICK_MS = 30_000

/**
 * What is known about warnings at a place. `off`: not in Poland, so IMGW has
 * none for it. After an `error` the warnings are the last known ones: an
 * empty list then does not mean there are none.
 */
export interface PlaceWarnings {
  status: 'off' | 'loading' | 'ready' | 'error'
  county: County | null
  warnings: MeteoWarning[]
  /** When the list was fetched, if IMGW has not answered since it got old. */
  staleSince: string | null
  /** The time they were picked for (ms). */
  now: number
}

const OFF: PlaceWarnings = { status: 'off', county: null, warnings: [], staleSince: null, now: 0 }
export const WARNINGS_LOADING: PlaceWarnings = { ...OFF, status: 'loading' }

const keyOf = ({ latitude, longitude }: Coordinates) => `${latitude},${longitude}`
const isNear = ({ latitude, longitude }: Coordinates) => nearPoland(latitude, longitude)

// Counties do not move: what the API said once holds for the visit. Reactive,
// so that a place abroad is known as one before the warnings come.
const counties = shallowReactive(new Map<string, County | null>())

/** Forgets the counties learnt so far (tests). */
export function clearKnownCounties() {
  counties.clear()
}

/** Asks for the counties of the points not known yet, all in one request. */
async function learnCounties(points: Coordinates[], signal: AbortSignal): Promise<void> {
  const unknown = points.filter((point) => !counties.has(keyOf(point))).slice(0, MAX_COUNTY_POINTS)
  if (unknown.length === 0) return
  const body = await apiGet<CountiesResponse>(
    '/api/counties',
    {
      lat: unknown.map((point) => point.latitude).join(','),
      lon: unknown.map((point) => point.longitude).join(',')
    },
    signal
  )
  if (!Array.isArray(body?.counties) || body.counties.length !== unknown.length)
    throw new ApiFailure('unknown')
  unknown.forEach((point, i) => counties.set(keyOf(point), body.counties[i]!))
}

/**
 * IMGW's weather warnings for some places, with one request for the
 * country's list and one for the places' counties; none when no place is
 * near Poland. Asks after the component is mounted, when the places change
 * and when the list is ten minutes old; sooner after an old list or a
 * failure. A hidden page does not look again until it is seen.
 */
export function usePlaceWarnings(points: () => Coordinates[]) {
  /** The last weather list, kept when a later look fails. */
  const list = shallowRef<WarningsResponse['meteo']>(null)
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  /** The last look learnt no counties: it says nothing of the places still without one. */
  const noCounties = ref(false)
  /** Looking again long after it was due, as on a computer that slept. */
  const overdue = ref(false)
  const now = ref(0)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let skew = 0
  /** When to look again, by this computer's clock; null while asking or with nothing to ask for. */
  let lookAt: number | null = null
  let earlyRetries = 0

  /** Plans the next look: `fetchedAt` is that of a current list, null when something is missing. */
  function lookAgain(fetchedAt: string | null) {
    const soon = fetchedAt === null && earlyRetries < EARLY_WARNINGS_RETRIES
    earlyRetries = soon ? earlyRetries + 1 : 0
    const age = fetchedAt ? Math.max(0, Date.now() + skew - Date.parse(fetchedAt)) : 0
    const rest = Math.max(WARNINGS_REFRESH_MS - age, 0) + REFRESH_MARGIN_MS
    lookAt = Date.now() + (soon || rest < WARNINGS_RETRY_MS ? WARNINGS_RETRY_MS : rest)
  }

  async function ask() {
    controller?.abort()
    lookAt = null
    const near = points().filter(isNear)
    if (near.length === 0) return
    const current = new AbortController()
    controller = current
    // Each on its own: a new place without its county takes nothing from the others.
    const [listed, learnt] = await Promise.allSettled([
      apiGet<unknown>('/api/warnings', {}, current.signal),
      learnCounties(near, current.signal)
    ])
    if (current.signal.aborted) return
    const body = listed.status === 'fulfilled' && isWarnings(listed.value) ? listed.value : null
    const meteo = body?.meteo ?? null
    // Without the weather list the last one stays, marked as not checked.
    if (meteo) {
      list.value = meteo
      const found = clockSkew(meteo, Date.now())
      // An old list cannot show that the clock is right: what a current one showed holds.
      if (found !== 0 || !meteo.stale) skew = found
    }
    status.value = meteo ? 'ready' : 'error'
    noCounties.value = learnt.status === 'rejected'
    overdue.value = false
    now.value = Date.now() + skew
    lookAgain(meteo && !meteo.stale && !noCounties.value ? meteo.fetchedAt : null)
  }

  function tick() {
    // `now` waits for an answer on its way: by an old list alone, a place
    // could seem to have no warnings.
    if (document.hidden || lookAt === null) return
    const wait = lookAt - Date.now()
    // Longer than ever planned: the clock was set back meanwhile.
    if (wait <= 0 || wait > WARNINGS_REFRESH_MS + REFRESH_MARGIN_MS) {
      overdue.value = wait < -WARNINGS_REFRESH_MS
      void ask()
    } else now.value = Date.now() + skew
  }

  /** What is known for one of the places. */
  function at(point: Coordinates | null): PlaceWarnings {
    if (!point || !isNear(point)) return OFF
    const county = counties.get(keyOf(point))
    if (county === null) return OFF
    if (county === undefined) {
      return { ...OFF, status: status.value === 'error' || noCounties.value ? 'error' : 'loading' }
    }
    const warnings = list.value ? warningsFor(list.value.warnings, county.code, now.value) : []
    // An empty list from before a long sleep does not mean there are none now.
    const unsure = overdue.value && status.value === 'ready' && warnings.length === 0
    return {
      status: unsure ? 'loading' : status.value,
      county,
      warnings,
      staleSince: list.value?.stale ? list.value.fetchedAt : null,
      now: now.value
    }
  }

  const key = computed(() => points().filter(isNear).map(keyOf).join(';'))
  onMounted(() => {
    void ask()
    timer = setInterval(tick, WARNINGS_TICK_MS)
    document.addEventListener('visibilitychange', tick)
    watch(key, () => {
      earlyRetries = 0
      if (!list.value) status.value = 'loading'
      noCounties.value = false
      void ask()
    })
  })
  onScopeDispose(() => {
    controller?.abort()
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', tick)
  })

  return { at }
}
