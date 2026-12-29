import type { ForecastResponse, Place } from '@weatherhub/shared'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { usePlacesStore } from '~/stores/places'
import { ApiFailure, apiGet, asFailure, orKept } from '~/utils/api'
import { parsePlaceSlug } from '~/utils/place-slug'
import { isId, nameIn } from '~/utils/stored-place'
import { formatCoordinates } from '~/utils/units'
import { DATA_REFRESH_MS, DATA_RETRIES, DATA_RETRY_MS } from './useApiData'
import type { Coordinates } from './useForecast'
import { useKnownPlace } from './useKnownPlace'
import { useAskAgain } from './useOnline'
import { useTicks } from './useTicks'

/**
 * What the page shows of a place. A position ("my location", a point on the
 * map) has no id: it carries the name of the nearest place, and its own
 * coordinates.
 */
export interface PlaceView {
  id: number | null
  name: string
  admin1: string | null
  country: string | null
  latitude: number
  longitude: number
  /** The place a position is named after, where that place is: "my places" can keep it. */
  nearest?: { id: number } & Coordinates
}

export type PlaceForecastStatus = 'loading' | 'ready' | 'not_found' | 'error'

/** How long a position waits for its name before it is shown without one. */
export const NAME_WAIT_MS = 1500

/** What `promise` gives within `ms`, or undefined. */
function firstOf<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let resolveLate!: (value: undefined) => void
  const late = new Promise<undefined>((resolve) => (resolveLate = resolve))
  const timer = setTimeout(() => resolveLate(undefined), ms)
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

// Not our API's answer (an HTML page from a misrouted /api, say) must not
// reach the components as data.
const isPlace = (body: unknown): body is Place =>
  isObject(body) &&
  isId(body.id) &&
  typeof body.name === 'string' &&
  Number.isFinite(body.latitude) &&
  Number.isFinite(body.longitude)

/** Whether an answer has the shape the forecast components read. */
export const isForecast = (body: unknown): body is ForecastResponse =>
  isObject(body) &&
  isObject(body.location) &&
  // Times of the place are computed from it: a value out of a day's range
  // would throw in render.
  typeof body.location.utcOffsetSeconds === 'number' &&
  Math.abs(body.location.utcOffsetSeconds) <= 86_400 &&
  isObject(body.current) &&
  isObject(body.meta) &&
  Array.isArray(body.hourly) &&
  Array.isArray(body.daily)

/** A forecast is shown no longer than the API itself would give it (docs/api.md). */
const HOLDS_MS = 48 * 3_600_000
/** Until when (ms) a forecast may be shown while a newer one cannot be had. */
export const forecastHolds = ({ meta }: ForecastResponse) =>
  Date.parse(meta.forecastFetchedAt) + HOLDS_MS

/** How long the API keeps a forecast: after that it has a newer one. */
const FRESH_MS = 3_600_000

/** The forecast the browser kept, marked as old: for a time without a connection. */
function keptForecast(error: unknown): ForecastResponse {
  const { kept } = asFailure(error)
  if (!isForecast(kept) || !(forecastHolds(kept) > Date.now())) throw error
  return { ...kept, meta: { ...kept.meta, stale: true } }
}

/**
 * The place and its forecast for a page address (`3094802-krakow` or
 * `@50.06,19.94`). A bad address is `not_found` without a request, and so
 * is a 404 from the API. Loads in the browser only: the static build has no
 * page for each place, so the server renders the loading state. `remember`:
 * whether it becomes the place viewed last.
 */
export function usePlaceForecast(
  slug: Ref<string>,
  locale: Ref<'pl' | 'en'>,
  { remember = true }: { remember?: boolean } = {}
) {
  const place = shallowRef<PlaceView | null>(null)
  const forecast = shallowRef<ForecastResponse | null>(null)
  const status = ref<PlaceForecastStatus>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  /** The name of a position is on its way, also after the page stopped waiting for it. */
  const naming = ref(false)
  // Taken now: load() also runs from a click, outside the setup context.
  const { t, localeProperties } = useNuxtApp().$i18n
  const places = usePlacesStore()
  const known = useKnownPlace()
  /**
   * Where the place is, often known before the API says so: then what goes by
   * the position waits for no name, and stays when the place cannot be loaded.
   */
  const point = computed<Coordinates | null>(() =>
    status.value === 'not_found' ? null : (place.value ?? known.point(slug.value))
  )

  let controller: AbortController | undefined
  let disposed = false
  let loading = false
  /** When the last load began (ms). */
  let askedAt = 0
  /** Tries in a row since the API gave an old answer, that one too. */
  let oldAnswers = 0
  /** Until when (ms) the API asked to be left alone. */
  let refusedUntil = 0
  /** The address remembered as the place viewed last. */
  let remembered: string | null = null
  /** The forecast on the page is what the browser kept. */
  let copied = false
  /** The address of the last load: a retry keeps its name on screen, a new address does not. */
  let loadedSlug: string | null = null

  /** `quietly`: with what is on the page staying there until there is something newer. */
  async function load({ quietly = false } = {}) {
    // The hydration hook can fire after the page is gone.
    if (disposed) return
    controller?.abort()
    const current = new AbortController()
    controller = current
    const target = parsePlaceSlug(slug.value)
    if (slug.value !== loadedSlug) place.value = null
    loadedSlug = slug.value
    if (!quietly) {
      failure.value = null
      forecast.value = null
      oldAnswers = 0
      naming.value = target?.kind === 'coords'
    }
    if (!target) {
      place.value = null
      status.value = 'not_found'
      return
    }
    if (!quietly) status.value = 'loading'
    loading = true
    askedAt = Date.now()
    // The forecast does not wait for the name either, when it can. A failure
    // waits until the forecast is awaited below.
    const there = known.point(slug.value)
    const early = there && getForecast(there.latitude, there.longitude, current.signal)
    early?.catch(() => {})
    try {
      let view: PlaceView
      /** The name may be in the other language: not one to remember in this one. */
      let guessed = false
      if (target.kind === 'id') {
        view = await placeView(target.id, current.signal).catch((error: unknown) => {
          guessed = true
          return viewHere(target.id, error)
        })
      } else {
        // The name gets a moment (a cached place answers at once); after that
        // the page goes on without it and takes the name when it comes.
        const position = positionView(target.lat, target.lon)
        const asked = nearestView(position, current.signal)
        void asked.then(() => {
          if (!current.signal.aborted) naming.value = false
        })
        const named = await firstOf(asked, NAME_WAIT_MS)
        // Asked again quietly, the page keeps the name it has.
        view = named ?? (quietly ? place.value : null) ?? position
        if (named === undefined) {
          const shown = view
          void asked.then((late) => {
            if (late && !current.signal.aborted && place.value === shown) place.value = late
          })
        }
      }
      if (current.signal.aborted) return
      // The header can show the name while the forecast is on its way.
      place.value = view
      // A place kept in this browser may have moved in GeoNames since.
      const same = there?.latitude === view.latitude && there.longitude === view.longitude
      let copy = false
      const body = await (
        early && same ? early : getForecast(view.latitude, view.longitude, current.signal)
      ).catch((error: unknown) => {
        copy = true
        return keptForecast(error)
      })
      if (current.signal.aborted) return
      if (!isForecast(body)) throw new ApiFailure('unknown')
      forecast.value = body
      copied = copy
      oldAnswers = !copy && body.meta.stale ? oldAnswers + 1 : 0
      refusedUntil = 0
      if (copy) again.soon()
      else again.reset()
      failure.value = null
      status.value = 'ready'
      // Not again for a newer forecast: another tab may have gone on to another place.
      if (remember && !guessed && !(quietly && remembered === slug.value)) {
        remembered = slug.value
        places.remember({
          slug: slug.value,
          id: view.id,
          lang: locale.value,
          name: view.name,
          latitude: view.latitude,
          longitude: view.longitude
        })
      }
    } catch (error) {
      if (current.signal.aborted) return
      if (quietly && forecast.value) {
        if (oldAnswers > 0) oldAnswers++
        refusedUntil = Date.now() + (asFailure(error).retryAfterSeconds ?? 0) * 1_000
        return
      }
      const why = asFailure(error)
      if (why.kind === 'not_found') {
        place.value = null
        status.value = 'not_found'
        return
      }
      failure.value = why
      status.value = 'error'
    } finally {
      if (controller === current) loading = false
    }
  }

  const getForecast = (lat: number, lon: number, signal: AbortSignal) =>
    apiGet<ForecastResponse>('/api/forecast', { lat, lon }, signal)

  async function placeView(id: number, signal: AbortSignal): Promise<PlaceView> {
    const query = { lang: locale.value }
    const body = await orKept(apiGet<Place>(`/api/places/${id}`, query, signal))
    if (!isPlace(body)) throw new ApiFailure('unknown')
    const { name, admin1, country, latitude, longitude } = body
    return { id: body.id, name, admin1, country, latitude, longitude }
  }

  /** The place as this browser knows it, when `error` says that there is no connection. */
  function viewHere(id: number, error: unknown): PlaceView {
    const mine = asFailure(error).kind === 'network' ? known.byId(id) : null
    if (!mine) throw error
    const { names, admin1, country, latitude, longitude } = mine
    return { id, name: nameIn(names, locale.value), admin1, country, latitude, longitude }
  }

  /** A position without a name: "My location" when it is the visitor's own, else its coordinates. */
  const positionView = (lat: number, lon: number): PlaceView => ({
    id: null,
    name: places.isOwnPosition(slug.value)
      ? t('place.myLocation')
      : formatCoordinates(lat, lon, localeProperties.value.language ?? locale.value),
    admin1: null,
    country: null,
    latitude: lat,
    longitude: lon
  })

  /**
   * The position named after the nearest town or village (5 km at most), the
   * way a place with an id is named; null when there is none or the name
   * cannot be had. Never rejects.
   */
  async function nearestView(position: PlaceView, signal: AbortSignal): Promise<PlaceView | null> {
    const { latitude: lat, longitude: lon } = position
    try {
      const body = await orKept(
        apiGet<Place>('/api/places/nearest', { lat, lon, lang: locale.value }, signal)
      )
      if (!isPlace(body)) return null
      const { id, name, admin1, country, latitude, longitude } = body
      return { ...position, name, admin1, country, nearest: { id, latitude, longitude } }
    } catch {
      return null
    }
  }

  const again = useAskAgain(() => {
    if (loading) return
    if (failure.value?.kind === 'network') void load()
    else if (forecast.value && copied && Date.now() >= refusedUntil) void load({ quietly: true })
  })
  useTicks(() => {
    if (loading || !forecast.value) return
    // A copy goes when its time is over.
    if (copied && forecastHolds(forecast.value) <= Date.now()) {
      forecast.value = null
      failure.value = new ApiFailure('network')
      status.value = 'error'
      return
    }
    // A page left open asks for a newer one when there may be one, and someone to see it.
    const { stale, forecastFetchedAt } = forecast.value.meta
    const isOld = stale || Date.now() - Date.parse(forecastFetchedAt) > FRESH_MS
    const isSoon = oldAnswers > 0 && oldAnswers <= DATA_RETRIES
    const askAt = Math.max(askedAt + (isSoon ? DATA_RETRY_MS : DATA_REFRESH_MS), refusedUntil)
    if (isOld && Date.now() >= askAt && !document.hidden) void load({ quietly: true })
  })
  if (import.meta.client) {
    // A prerendered page shows the loading state: load once hydration ends,
    // so the first client render matches it. The address gets its query back
    // at that moment too, which must not make it load twice.
    const nuxtApp = tryUseNuxtApp()
    let hydrating = nuxtApp?.isHydrating === true
    watch([slug, locale], () => {
      again.reset()
      if (!hydrating) void load()
    })
    if (hydrating)
      nuxtApp!.hooks.hookOnce('app:suspense:resolve', () => {
        hydrating = false
        void load()
      })
    else void load()
  }

  onScopeDispose(() => {
    disposed = true
    controller?.abort()
  })

  return { place, point, forecast, status, failure, naming, retry: () => void load() }
}
