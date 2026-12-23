import { Injectable, Logger } from '@nestjs/common'
import {
  type Language,
  MAP_CITIES,
  type MapCitiesResponse,
  type MapCity,
  type MapHour
} from '@weatherhub/shared'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { LoadedValueInvalidError } from '../cache/cached-fetcher.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { ForecastService, type HourlyResult } from '../forecast/forecast.service.js'
import { cacheControl } from '../http/cache-headers.js'
import {
  NewPlacesQuota,
  type NewPlacesLimits,
  TooManyNewPlacesError
} from '../http/new-places-quota.js'
import { UpstreamError } from '../open-meteo/open-meteo.client.js'

/**
 * City forecasts the map may load, for all visitors together: rounds of the
 * whole list. The cache asks for one an hour, 24 a day; the rest is for trying
 * again. A failed call costs budget too, so without this limit an outage of
 * the source would let the map spend the whole site's day. Three rounds an
 * hour, 40 a day: the day still holds every hourly refresh after 8 hours of an
 * outage. Loads refused before they went
 * out (no turn in the client, a block) count as well.
 */
export const MAP_LIMITS: NewPlacesLimits = {
  minute: MAP_CITIES.length,
  hour: 3 * MAP_CITIES.length,
  day: 40 * MAP_CITIES.length
}
/** The key all visitors share in the quota. */
const EVERYONE = 'map'

/** The quota of the map (its own provider, apart from NewPlacesQuota). */
export class MapQuota extends NewPlacesQuota {
  constructor(limits: NewPlacesLimits = MAP_LIMITS, clock?: () => number) {
    super(limits, clock)
  }
}

/** How long a map with cities missing may be cached: they may be back soon. */
export const PARTIAL_MAX_AGE_SECONDS = 60

export interface MapCitiesResult {
  body: MapCitiesResponse
  cacheControl: string
}

type Outcome = { ok: true; result: HourlyResult } | { ok: false; error: unknown }

@Injectable()
export class MapService {
  private readonly logger = new Logger(MapService.name)

  constructor(
    private readonly forecasts: ForecastService,
    private readonly quota: MapQuota
  ) {}

  /**
   * The next 48 hours at every map city. A city the source or the budget has
   * no forecast for gets `forecast: null`; when that is all of them, the first
   * error is thrown, as for a single forecast. All are asked for at once: the
   * client sends a few calls at a time and gives up on those that wait too long.
   */
  async cities(lang: Language): Promise<MapCitiesResult> {
    const outcomes = await Promise.all(MAP_CITIES.map((city) => this.read(city)))
    // One time for the whole answer: a city read as fresh can expire while
    // another one is still loading.
    const now = new Date()
    const results = outcomes.flatMap((o) =>
      o.ok ? [{ ...o.result, stale: o.result.stale || o.result.freshUntil <= now }] : []
    )
    const errors = outcomes.flatMap((o) => (o.ok ? [] : [o.error]))
    if (errors.length > 0) {
      // Names only, as in ApiExceptionFilter: messages can hold the source URL.
      const names = [...new Set(errors.map((e) => (e as Error).name))].join(', ')
      this.logger.warn(`Map without ${errors.length} of ${outcomes.length} cities: ${names}`)
    }
    if (results.length === 0) throw errors[0]

    return {
      body: {
        cities: MAP_CITIES.map(({ id, name, latitude, longitude }, i) => {
          const outcome = outcomes[i]!
          return {
            id,
            name: name[lang],
            latitude,
            longitude,
            forecast: outcome.ok
              ? {
                  utcOffsetSeconds: outcome.result.utcOffsetSeconds,
                  hourly: outcome.result.hourly.map(toMapHour)
                }
              : null
          }
        }),
        meta: {
          fetchedAt: new Date(Math.min(...results.map((r) => r.fetchedAt.getTime()))).toISOString(),
          stale: results.some((r) => r.stale)
        }
      },
      cacheControl: cacheControl(
        results,
        now,
        errors.length > 0 ? PARTIAL_MAX_AGE_SECONDS : undefined
      )
    }
  }

  /** Takes one load from the map's share of the budget; none left reads as the budget used up. */
  private readonly take = (): void => {
    try {
      this.quota.take(EVERYONE)
    } catch (error) {
      if (error instanceof TooManyNewPlacesError) throw new BudgetExhaustedError(error.retryAt)
      throw error
    }
  }

  /** One city's hours, or why there are none. Anything but a source error is a bug: thrown. */
  private async read(city: MapCity): Promise<Outcome> {
    try {
      return {
        ok: true,
        result: await this.forecasts.hourly(city.latitude, city.longitude, this.take)
      }
    } catch (error) {
      if (!isSourceError(error)) throw error
      return { ok: false, error }
    }
  }
}

function toMapHour({ time, temperature, precipitation, weatherCode }: MapHour): MapHour {
  return { time, temperature, precipitation, weatherCode }
}

function isSourceError(error: unknown): boolean {
  return (
    error instanceof UpstreamError ||
    error instanceof BudgetExhaustedError ||
    error instanceof StorageUnavailableError ||
    error instanceof LoadedValueInvalidError
  )
}
