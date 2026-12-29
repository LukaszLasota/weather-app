import { Injectable } from '@nestjs/common'
import {
  FORECAST_DAYS,
  FORECAST_HOURS,
  type ForecastDay,
  type ForecastHour,
  type ForecastResponse,
  forecastCurrentSchema,
  forecastDaySchema,
  forecastHourSchema,
  forecastLocationSchema,
  gridKey,
  roundToGrid
} from '@weatherhub/shared'
import { z } from 'zod'
import {
  type CachePolicy,
  CachedFetcher,
  type CachedGetOptions,
  type CachedResult
} from '../cache/cached-fetcher.js'
import { cacheControl, type Freshness } from '../http/cache-headers.js'
import { NewPlacesQuota, onceForRequest } from '../http/new-places-quota.js'
import { currentRequest } from '../http/request-context.js'
import { MetricsService } from '../observability/metrics.service.js'
import { OpenMeteoClient } from '../open-meteo/open-meteo.client.js'

const STALE_MS = 48 * 3_600_000
export const CURRENT_POLICY: CachePolicy = { freshMs: 15 * 60_000, staleMs: STALE_MS }
export const FORECAST_POLICY: CachePolicy = { freshMs: 3_600_000, staleMs: STALE_MS }
/**
 * How long the first visitor in a while waits for a newer forecast. The source
 * mostly answers within a second; when it is silent, the old one is served.
 */
export const REFRESH_WAIT_MS = 2000
/** Longer than a call to the source lasts with all around it: the slot, the budget, the write. */
const PATIENT_WAIT_MS = 15_000

// The two cache entries a forecast is built from. A new shape needs a new
// key version (v2): entries of the old shape then simply count as missing.
const currentEntrySchema = z.object({
  location: forecastLocationSchema,
  current: forecastCurrentSchema
})
const forecastEntrySchema = z.object({
  location: forecastLocationSchema,
  hourly: z.array(forecastHourSchema).length(FORECAST_HOURS),
  daily: z.array(forecastDaySchema).length(FORECAST_DAYS)
})

export interface ForecastResult {
  body: ForecastResponse
  cacheControl: string
}

/** The hourly part of a forecast, with how fresh it is. */
export interface HourlyResult extends Freshness {
  hourly: ForecastHour[]
  /** Offset of the local times in `hourly`. */
  utcOffsetSeconds: number
  fetchedAt: Date
}

@Injectable()
export class ForecastService {
  constructor(
    private readonly fetcher: CachedFetcher,
    private readonly client: OpenMeteoClient,
    private readonly quota: NewPlacesQuota,
    private readonly metrics: MetricsService
  ) {}

  /**
   * The forecast for the grid cell holding `lat`, `lon`: current conditions
   * and the 48-hour/16-day forecast, two cache entries read in parallel. A
   * cell new to the cache takes one fetch from the client's quota, however
   * many of the two entries it loads.
   */
  async forecast(lat: number, lon: number): Promise<ForecastResult> {
    const gridLat = roundToGrid(lat)
    const gridLon = roundToGrid(lon)
    const cell = gridKey(lat, lon)
    const ip = currentRequest()?.clientIp ?? 'unknown'
    const beforeLoad = onceForRequest(() => this.quota.take(ip))

    const [current, forecast] = await Promise.all([
      this.metrics.track(
        'current',
        this.fetcher.get(
          `current:v2:${cell}`,
          currentEntrySchema,
          CURRENT_POLICY,
          () => this.client.current(gridLat, gridLon),
          { beforeLoad, label: 'current', waitMs: REFRESH_WAIT_MS }
        )
      ),
      this.forecastEntry(lat, lon, { beforeLoad, waitMs: REFRESH_WAIT_MS })
    ])

    return {
      body: {
        location: forecast.value.location,
        current: current.value.current,
        hourly: forecast.value.hourly,
        daily: forecast.value.daily,
        meta: {
          currentFetchedAt: current.fetchedAt.toISOString(),
          forecastFetchedAt: forecast.fetchedAt.toISOString(),
          stale: current.stale || forecast.stale
        }
      },
      cacheControl: cacheControl([current, forecast], new Date())
    }
  }

  /**
   * The next 48 hours for the grid cell holding `lat`, `lon`, from the same
   * cache entry as `forecast`. It takes nothing from the client's quota: the
   * caller bounds the loads with `beforeLoad`, which throws to refuse one.
   */
  async hourly(lat: number, lon: number, beforeLoad: () => void): Promise<HourlyResult> {
    const { value, fetchedAt, freshUntil, stale } = await this.forecastEntry(lat, lon, {
      beforeLoad
    })
    return {
      hourly: value.hourly,
      utcOffsetSeconds: value.location.utcOffsetSeconds,
      fetchedAt,
      freshUntil,
      stale
    }
  }

  /**
   * The next 16 days for the grid cell holding `lat`, `lon`, from the same
   * entry, for someone who can wait: an old one is served only when the source
   * has not given a newer one. `beforeLoad` as for `hourly`.
   */
  async daily(
    lat: number,
    lon: number,
    beforeLoad: () => void
  ): Promise<{ daily: ForecastDay[]; fetchedAt: Date }> {
    const { value, fetchedAt } = await this.forecastEntry(lat, lon, {
      beforeLoad,
      waitMs: PATIENT_WAIT_MS
    })
    return { daily: value.daily, fetchedAt }
  }

  /** The 48-hour/16-day entry of a grid cell; `beforeLoad` in the options may refuse a load. */
  private forecastEntry(
    lat: number,
    lon: number,
    options: Pick<CachedGetOptions, 'beforeLoad' | 'waitMs'>
  ): Promise<CachedResult<z.infer<typeof forecastEntrySchema>>> {
    return this.metrics.track(
      'forecast',
      this.fetcher.get(
        `forecast:v1:${gridKey(lat, lon)}`,
        forecastEntrySchema,
        FORECAST_POLICY,
        () => this.client.forecast(roundToGrid(lat), roundToGrid(lon)),
        { ...options, label: 'forecast' }
      )
    )
  }
}
