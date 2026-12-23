import {
  MAX_COUNTY_POINTS,
  nearPoland,
  type CountiesResponse,
  type County,
  type HydroWarning,
  type MeteoWarning,
  type VoivodeshipCode,
  type WarningsResponse
} from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { clockSkew, isWarnings, riverWarningsFor, warningsFor } from '~/utils/warnings'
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

type Status = 'loading' | 'ready' | 'error'

/** What is known about the warnings of one kind at a place. */
interface Known<Warning> {
  /**
   * `off`: not in Poland, so IMGW has none for it. After an `error` the
   * warnings are the last known ones: an empty list then does not mean there
   * are none.
   */
  status: 'off' | Status
  warnings: Warning[]
  /** When the list was fetched, if IMGW has not answered since it got old. */
  staleSince: string | null
  /** False when some of IMGW's list could not be read: a warning may be missing. */
  complete: boolean
  /** The time they were picked for (ms). */
  now: number
}
/** The weather warnings for a place's county. */
export type PlaceWarnings = Known<MeteoWarning> & { county: County | null }
/** The warnings about rivers in a place's voivodeship. */
export type RiverWarnings = Known<HydroWarning> & { voivodeship: VoivodeshipCode | null }

const OFF = { status: 'off', warnings: [], staleSince: null, complete: true, now: 0 } as const
export const WARNINGS_LOADING: PlaceWarnings = {
  ...OFF,
  status: 'loading',
  warnings: [],
  county: null
}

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
 * IMGW's warnings for some places, with one request for the country's lists
 * and one for the places' counties; none when no place is near Poland. Asks
 * after the component is mounted, when the places change and when a list is
 * ten minutes old; sooner after an old list or a failure. A hidden page does
 * not look again until it is seen.
 */
export function usePlaceWarnings(points: () => Coordinates[]) {
  /** The last lists, each kept when a later look fails. */
  const meteo = shallowRef<WarningsResponse['meteo']>(null)
  const hydro = shallowRef<WarningsResponse['hydro']>(null)
  const status = shallowRef<{ meteo: Status; hydro: Status }>({
    meteo: 'loading',
    hydro: 'loading'
  })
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

  /** Plans the next look: soon, a few times, unless all is there; else when a `current` list gets old. */
  function lookAgain(all: boolean, current: { fetchedAt: string }[]) {
    const soon = !all && earlyRetries < EARLY_WARNINGS_RETRIES
    earlyRetries = soon ? earlyRetries + 1 : 0
    const ages = current.map((list) => Date.now() + skew - Date.parse(list.fetchedAt))
    const age = Math.max(0, ...ages)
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
    // In place of a list that is missing the last one stays, marked as not checked.
    meteo.value = body?.meteo ?? meteo.value
    hydro.value = body?.hydro ?? hydro.value
    status.value = {
      meteo: body?.meteo ? 'ready' : 'error',
      hydro: body?.hydro ? 'ready' : 'error'
    }
    const lists = body ? [body.meteo, body.hydro].filter((list) => list !== null) : []
    const fresh = lists.filter((list) => !list.stale)
    const telling = fresh[0] ?? lists[0]
    if (telling) {
      const found = clockSkew(telling, Date.now())
      // An old list cannot show that the clock is right: what a current one showed holds.
      if (found !== 0 || !telling.stale) skew = found
    }
    noCounties.value = learnt.status === 'rejected'
    overdue.value = false
    now.value = Date.now() + skew
    lookAgain(fresh.length === 2 && !noCounties.value, fresh)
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

  /** The county of a place; null abroad, undefined while it is not known. */
  const countyOf = (point: Coordinates | null) =>
    point && isNear(point) ? counties.get(keyOf(point)) : null
  function statusAt(county: County | undefined, listed: Status, warnings: unknown[]): Status {
    // A list says nothing of a place before its county is known.
    if (!county) return listed === 'error' || noCounties.value ? 'error' : 'loading'
    // An empty list from before a long sleep does not mean there are none now.
    const unsure = overdue.value && listed === 'ready' && warnings.length === 0
    return unsure ? 'loading' : listed
  }
  const trust = (list: WarningsResponse['meteo'] | WarningsResponse['hydro']) => ({
    staleSince: list?.stale ? list.fetchedAt : null,
    complete: list?.complete !== false
  })

  /** The weather warnings for one of the places. */
  function at(point: Coordinates | null): PlaceWarnings {
    const county = countyOf(point)
    if (county === null) return { ...OFF, warnings: [], county }
    const list = meteo.value
    const warnings = county && list ? warningsFor(list.warnings, county.code, now.value) : []
    return {
      status: statusAt(county, status.value.meteo, warnings),
      county: county ?? null,
      warnings,
      ...trust(list),
      now: now.value
    }
  }

  /** The warnings about rivers for one of the places. */
  function riversAt(point: Coordinates | null): RiverWarnings {
    const county = countyOf(point)
    if (county === null) return { ...OFF, warnings: [], voivodeship: null }
    const list = hydro.value
    const warnings =
      county && list ? riverWarningsFor(list.warnings, county.voivodeship, now.value) : []
    return {
      status: statusAt(county, status.value.hydro, warnings),
      voivodeship: county?.voivodeship ?? null,
      warnings,
      ...trust(list),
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
      status.value = {
        meteo: meteo.value ? status.value.meteo : 'loading',
        hydro: hydro.value ? status.value.hydro : 'loading'
      }
      noCounties.value = false
      void ask()
    })
  })
  onScopeDispose(() => {
    controller?.abort()
    clearInterval(timer)
    if (import.meta.client) document.removeEventListener('visibilitychange', tick)
  })

  return { at, riversAt }
}
