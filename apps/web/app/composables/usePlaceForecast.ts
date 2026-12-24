import type { ForecastResponse, Place } from '@weatherhub/shared'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { usePlacesStore } from '~/stores/places'
import { ApiFailure, apiGet } from '~/utils/api'
import { parsePlaceSlug } from '~/utils/place-slug'
import { formatCoordinates } from '~/utils/units'
import type { Coordinates } from './useForecast'
import { useKnownPoint } from './useKnownPoint'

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
  // Taken now: load() also runs from a click, outside the setup context.
  const { t, localeProperties } = useNuxtApp().$i18n
  const places = usePlacesStore()
  const knownPoint = useKnownPoint()
  /**
   * Where the place is, often known before the API says so: then what goes by
   * the position waits for no name, and stays when the place cannot be loaded.
   */
  const point = computed<Coordinates | null>(() =>
    status.value === 'not_found' ? null : (place.value ?? knownPoint(slug.value))
  )

  let controller: AbortController | undefined
  let disposed = false
  /** The address of the last load: a retry keeps its name on screen, a new address does not. */
  let loadedSlug: string | null = null

  async function load() {
    // The hydration hook can fire after the page is gone.
    if (disposed) return
    controller?.abort()
    const current = new AbortController()
    controller = current
    const target = parsePlaceSlug(slug.value)
    if (slug.value !== loadedSlug) place.value = null
    loadedSlug = slug.value
    failure.value = null
    forecast.value = null
    if (!target) {
      place.value = null
      status.value = 'not_found'
      return
    }
    status.value = 'loading'
    // The forecast does not wait for the name either, when it can. A failure
    // waits until the forecast is awaited below.
    const known = knownPoint(slug.value)
    const early = known && getForecast(known.latitude, known.longitude, current.signal)
    early?.catch(() => {})
    try {
      let view: PlaceView
      if (target.kind === 'id') {
        const body = await apiGet<Place>(
          `/api/places/${target.id}`,
          { lang: locale.value },
          current.signal
        )
        if (!isPlace(body)) throw new ApiFailure('unknown')
        view = {
          id: body.id,
          name: body.name,
          admin1: body.admin1,
          country: body.country,
          latitude: body.latitude,
          longitude: body.longitude
        }
      } else {
        // The name gets a moment (a cached place answers at once); after that
        // the page goes on without it and takes the name when it comes.
        const position = positionView(target.lat, target.lon)
        const naming = nearestView(position, current.signal)
        const named = await firstOf(naming, NAME_WAIT_MS)
        view = named ?? position
        if (named === undefined) {
          const shown = view
          void naming.then((late) => {
            if (late && !current.signal.aborted && place.value === shown) place.value = late
          })
        }
      }
      if (current.signal.aborted) return
      // The header can show the name while the forecast is on its way.
      place.value = view
      // A place kept in this browser may have moved in GeoNames since.
      const same = known?.latitude === view.latitude && known.longitude === view.longitude
      const body = await (early && same
        ? early
        : getForecast(view.latitude, view.longitude, current.signal))
      if (current.signal.aborted) return
      if (!isForecast(body)) throw new ApiFailure('unknown')
      forecast.value = body
      status.value = 'ready'
      if (remember)
        places.remember({
          slug: slug.value,
          id: view.id,
          lang: locale.value,
          name: view.name,
          latitude: view.latitude,
          longitude: view.longitude
        })
    } catch (error) {
      if (current.signal.aborted) return
      const known =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
      if (known.kind === 'not_found') {
        place.value = null
        status.value = 'not_found'
        return
      }
      failure.value = known
      status.value = 'error'
    }
  }

  const getForecast = (lat: number, lon: number, signal: AbortSignal) =>
    apiGet<ForecastResponse>('/api/forecast', { lat, lon }, signal)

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
      const body = await apiGet<Place>(
        '/api/places/nearest',
        { lat, lon, lang: locale.value },
        signal
      )
      if (!isPlace(body)) return null
      return { ...position, name: body.name, admin1: body.admin1, country: body.country }
    } catch {
      return null
    }
  }

  if (import.meta.client) {
    // A prerendered page shows the loading state: load once hydration ends,
    // so the first client render matches it. The address gets its query back
    // at that moment too, which must not make it load twice.
    const nuxtApp = tryUseNuxtApp()
    let hydrating = nuxtApp?.isHydrating === true
    watch([slug, locale], () => {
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

  return { place, point, forecast, status, failure, retry: () => void load() }
}
