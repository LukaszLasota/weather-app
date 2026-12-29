import {
  MAX_COUNTY_POINTS,
  nearPoland,
  type CountiesResponse,
  type County,
  type HydroWarning,
  type MeteoWarning,
  type VoivodeshipCode
} from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, shallowReactive, watch } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { riverWarningsFor, warningsFor } from '~/utils/warnings'
import type { Coordinates } from './useForecast'
import { type KnownWarnings, type WarningsStatus, useWarnings } from './useWarnings'

/** `off`: not in Poland, so IMGW has none for it. */
type AtPlace<Warning> = Omit<KnownWarnings<Warning>, 'status'> & { status: 'off' | WarningsStatus }
/** The weather warnings for a place's county. */
export type PlaceWarnings = AtPlace<MeteoWarning> & { county: County | null }
/** The warnings about rivers in a place's voivodeship. */
export type RiverWarnings = AtPlace<HydroWarning> & { voivodeship: VoivodeshipCode | null }

const OFF = { status: 'off', warnings: [], staleSince: null, complete: true, now: 0 } as const
export const WARNINGS_LOADING: PlaceWarnings = {
  ...OFF,
  status: 'loading',
  warnings: [],
  county: null
}
export const RIVER_WARNINGS_LOADING: RiverWarnings = {
  ...OFF,
  status: 'loading',
  warnings: [],
  voivodeship: null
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

/** The county of a place; null abroad, undefined while it is not known. */
const countyOf = (point: Coordinates | null) =>
  point && isNear(point) ? counties.get(keyOf(point)) : null

/** Only which county each place is in: `undefined` also when the API could not say. */
export function usePlaceCounties(points: () => Coordinates[]) {
  const controller = new AbortController()
  onScopeDispose(() => controller.abort())
  onMounted(() =>
    watch(
      points,
      (now) => {
        learnCounties(now.filter(isNear), controller.signal).catch(() => {})
      },
      { immediate: true }
    )
  )
  return countyOf
}

/**
 * IMGW's warnings for some places, with one request for the country's lists
 * and one for the places' counties; none when no place is near Poland.
 */
export function usePlaceWarnings(points: () => Coordinates[]) {
  /** Each place once: it may have more than one tile. */
  const near = () => [
    ...new Map(points().flatMap((point) => (isNear(point) ? [[keyOf(point), point]] : []))).values()
  ]
  const { meteo, hydro, status, missed, now, known, restart } = useWarnings(
    () => near().length > 0,
    (signal) => learnCounties(near(), signal)
  )

  /** A list says nothing of a place before its county is known. */
  const waiting = (listed: WarningsStatus) => ({
    ...OFF,
    status: listed === 'error' || missed.value ? ('error' as const) : ('loading' as const),
    warnings: []
  })

  /** The weather warnings for one of the places. */
  function at(point: Coordinates | null): PlaceWarnings {
    const county = countyOf(point)
    if (county === null) return { ...OFF, warnings: [], county }
    if (!county) return { ...waiting(status.value.meteo), county: null }
    const warnings = warningsFor(meteo.value?.warnings ?? [], county.code, now.value)
    return { ...known('meteo', warnings), county }
  }

  /** The warnings about rivers for one of the places. */
  function riversAt(point: Coordinates | null): RiverWarnings {
    const county = countyOf(point)
    if (county === null) return { ...OFF, warnings: [], voivodeship: null }
    if (!county) return { ...waiting(status.value.hydro), voivodeship: null }
    const { voivodeship } = county
    const warnings = riverWarningsFor(hydro.value?.warnings ?? [], voivodeship, now.value)
    return { ...known('hydro', warnings), voivodeship }
  }

  // Whatever their order, which a person may change.
  const key = computed(() => near().map(keyOf).sort().join(';'))
  onMounted(() => watch(key, restart))

  return { at, riversAt, retry: restart }
}
