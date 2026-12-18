import type { ForecastResponse, Place } from '@weatherhub/shared'
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'
import { parsePlaceSlug } from '~/utils/place-slug'

/** What the page shows of a place; a position from "my location" has no id. */
export interface PlaceView {
  id: number | null
  name: string
  admin1: string | null
  country: string | null
  latitude: number
  longitude: number
}

export type PlaceForecastStatus = 'loading' | 'ready' | 'not_found' | 'error'

/** The place viewed last, for the "Forecast" link (stage 2, task 9). */
export const LAST_PLACE_KEY = 'weatherhub:last-place:v1'

export interface LastPlace {
  slug: string
  name: string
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

const isForecast = (body: unknown): body is ForecastResponse =>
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

function remember(last: LastPlace) {
  try {
    localStorage.setItem(LAST_PLACE_KEY, JSON.stringify(last))
  } catch {
    // Full or blocked storage: nothing to remember.
  }
}

/**
 * The place and its forecast for a page address (`3094802-krakow` or
 * `@50.06,19.94`). A bad address is `not_found` without a request, and so
 * is a 404 from the API. Loads in the browser only: the static build has no
 * page for each place, so the server renders the loading state.
 */
export function usePlaceForecast(slug: Ref<string>, locale: Ref<'pl' | 'en'>) {
  const place = shallowRef<PlaceView | null>(null)
  const forecast = shallowRef<ForecastResponse | null>(null)
  const status = ref<PlaceForecastStatus>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  // Taken now: load() also runs from a click, outside the setup context.
  const { t } = useNuxtApp().$i18n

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
        view = {
          id: null,
          name: t('place.myLocation'),
          admin1: null,
          country: null,
          latitude: target.lat,
          longitude: target.lon
        }
      }
      if (current.signal.aborted) return
      // The header can show the name while the forecast is on its way.
      place.value = view
      const body = await apiGet<ForecastResponse>(
        '/api/forecast',
        { lat: view.latitude, lon: view.longitude },
        current.signal
      )
      if (current.signal.aborted) return
      if (!isForecast(body)) throw new ApiFailure('unknown')
      forecast.value = body
      status.value = 'ready'
      remember({ slug: slug.value, name: view.name })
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

  if (import.meta.client) {
    watch([slug, locale], () => void load())
    // A prerendered page shows the loading state: load once hydration ends,
    // so the first client render matches it.
    const nuxtApp = tryUseNuxtApp()
    if (nuxtApp?.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', () => void load())
    else void load()
  }

  onScopeDispose(() => {
    disposed = true
    controller?.abort()
  })

  return { place, forecast, status, failure, retry: () => void load() }
}
