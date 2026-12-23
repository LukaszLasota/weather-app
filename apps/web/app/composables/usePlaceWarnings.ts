import {
  MAX_COUNTY_POINTS,
  nearPoland,
  type CountiesResponse,
  type County,
  type MeteoWarning,
  type WarningsResponse
} from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { isWarnings, warningsFor } from '~/utils/warnings'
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
}

const OFF: PlaceWarnings = { status: 'off', county: null, warnings: [], staleSince: null }
export const WARNINGS_LOADING: PlaceWarnings = { ...OFF, status: 'loading' }

const keyOf = ({ latitude, longitude }: Coordinates) => `${latitude},${longitude}`
const isNear = ({ latitude, longitude }: Coordinates) => nearPoland(latitude, longitude)

// Counties do not move: what the API said once holds for the visit.
const counties = new Map<string, County | null>()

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
 * and when the list is ten minutes old; sooner after an old list or a failure.
 */
export function usePlaceWarnings(points: () => Coordinates[]) {
  const answer = shallowRef<WarningsResponse | null>(null)
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  /** When the page last looked; warnings that ended by then are left out. */
  const now = ref(0)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let earlyRetries = 0

  function stop() {
    controller?.abort()
    clearTimeout(timer)
  }

  /** Plans the next look: `fetchedAt` is that of a current list, null without one. */
  function lookAgain(fetchedAt: string | null) {
    const soon = fetchedAt === null && earlyRetries < EARLY_WARNINGS_RETRIES
    earlyRetries = soon ? earlyRetries + 1 : 0
    // Within bounds, as this computer's clock can be wrong.
    const age = fetchedAt ? Math.max(0, Date.now() - Date.parse(fetchedAt)) : 0
    const rest = Math.max(WARNINGS_REFRESH_MS - age, 0) + REFRESH_MARGIN_MS
    const wait = soon || rest < WARNINGS_RETRY_MS ? WARNINGS_RETRY_MS : rest
    timer = setTimeout(() => void ask(), wait)
  }

  async function ask() {
    stop()
    const near = points().filter(isNear)
    if (near.length === 0) return
    const current = new AbortController()
    controller = current
    try {
      const [body] = await Promise.all([
        apiGet<unknown>('/api/warnings', {}, current.signal),
        learnCounties(near, current.signal)
      ])
      if (current.signal.aborted) return
      if (!isWarnings(body)) throw new ApiFailure('unknown')
      // Without the weather list the last one stays, marked as not checked.
      if (body.meteo) answer.value = body
      status.value = body.meteo ? 'ready' : 'error'
      now.value = Date.now()
      lookAgain(body.meteo && !body.meteo.stale ? body.meteo.fetchedAt : null)
    } catch {
      if (current.signal.aborted) return
      status.value = 'error'
      now.value = Date.now()
      lookAgain(null)
    }
  }

  /** What is known for one of the places. */
  function at(point: Coordinates | null): PlaceWarnings {
    if (!point || !isNear(point)) return OFF
    // Read before the map, which is not reactive: it changes only before `now` does.
    const checkedAt = now.value
    const county = counties.get(keyOf(point))
    if (county === null) return OFF
    if (county === undefined) {
      return { ...OFF, status: status.value === 'error' ? 'error' : 'loading' }
    }
    const list = answer.value?.meteo ?? null
    return {
      status: status.value,
      county,
      warnings: list ? warningsFor(list.warnings, county.code, checkedAt) : [],
      staleSince: list?.stale ? list.fetchedAt : null
    }
  }

  const key = computed(() => points().filter(isNear).map(keyOf).join(';'))
  onMounted(() => {
    void ask()
    watch(key, () => {
      earlyRetries = 0
      if (!answer.value) status.value = 'loading'
      void ask()
    })
  })
  onScopeDispose(stop)

  return { at }
}
