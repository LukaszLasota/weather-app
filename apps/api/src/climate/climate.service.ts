import { Inject, Injectable } from '@nestjs/common'
import {
  CLIMATE_FUTURE_DAYS,
  CLIMATE_PAST_DAYS,
  CLIMATE_PERIOD,
  type ClimateActual,
  type ClimateNormal,
  type ClimateNormalsState,
  type ClimateResponse,
  forecastLocationSchema,
  gridKey,
  roundToGrid
} from '@weatherhub/shared'
import { z } from 'zod'
import { type CachePolicy, CachedFetcher, REFRESH_WAIT_MS } from '../cache/cached-fetcher.js'
import { NO_STORE, cacheControl } from '../http/cache-headers.js'
import { NewPlacesQuota, onceForRequest } from '../http/new-places-quota.js'
import { currentRequest } from '../http/request-context.js'
import {
  OpenMeteoClient,
  RECENT_FORECAST_DAYS,
  RECENT_PAST_DAYS
} from '../open-meteo/open-meteo.client.js'
import { type ClimateCell, ClimateNormalsStore } from './climate-normals.store.js'
import { ClimatePreparer } from './climate-preparer.js'
import { PowerNormals } from './power-normals.js'

/** The recent days change with each model run: an hour, as the forecast. */
export const RECENT_POLICY: CachePolicy = { freshMs: 3_600_000, staleMs: 48 * 3_600_000 }

/** The ERA5 grid of the normals: 0.25°. */
const NORMALS_STEP = 0.25

/** The ERA5 cell a point is in, by its centre. */
export function normalsCell(latitude: number, longitude: number): ClimateCell {
  return {
    latitude: roundToGrid(latitude, NORMALS_STEP),
    longitude: roundToGrid(longitude, NORMALS_STEP)
  }
}

/** Injection token of the clock (ms), for tests. */
export const CLIMATE_CLOCK = Symbol('CLIMATE_CLOCK')

const value = z.number().nullable()
const recentEntrySchema = z.object({
  location: forecastLocationSchema,
  days: z
    .array(
      z.object({
        date: z.string(),
        temperatureMax: value,
        temperatureMin: value,
        temperatureMean: value,
        precipitation: value,
        snowfall: value
      })
    )
    .length(RECENT_PAST_DAYS + RECENT_FORECAST_DAYS)
})

const NO_VALUES: ClimateActual = {
  temperatureMax: null,
  temperatureMin: null,
  temperatureMean: null,
  precipitation: null,
  snowfall: null
}

export interface ClimateResult {
  body: ClimateResponse
  cacheControl: string
}

@Injectable()
export class ClimateService {
  constructor(
    private readonly fetcher: CachedFetcher,
    private readonly client: OpenMeteoClient,
    private readonly quota: NewPlacesQuota,
    private readonly store: ClimateNormalsStore,
    private readonly preparer: ClimatePreparer,
    private readonly power: PowerNormals,
    @Inject(CLIMATE_CLOCK) private readonly clock: () => number
  ) {}

  /**
   * The last 30 days, today and the next 7 at the place, each with the
   * 1991–2020 normal of its calendar day. The recent days come from the
   * forecast grid cell (0.1°), cached for an hour; the normals from the
   * ERA5 cell (0.25°). A cell without normals is queued for preparation
   * and the days come without them until it is ready.
   */
  async climate(lat: number, lon: number): Promise<ClimateResult> {
    const ip = currentRequest()?.clientIp ?? 'unknown'
    const take = onceForRequest(() => this.quota.take(ip))
    const recent = await this.fetcher.get(
      `climate-recent:v1:${gridKey(lat, lon)}`,
      recentEntrySchema,
      RECENT_POLICY,
      () => this.client.recentDaily(roundToGrid(lat), roundToGrid(lon)),
      // One new place per request, whether it needs the recent days, a stand-in, or both.
      { beforeLoad: take, label: 'climate-recent', waitMs: REFRESH_WAIT_MS }
    )

    const now = new Date(this.clock())
    const { location } = recent.value
    const dates = datesAround(localDate(now, location.utcOffsetSeconds))
    const today = dates[CLIMATE_PAST_DAYS]!
    const cell = normalsCell(lat, lon)
    const monthDays = dates.map((date) => date.slice(5))
    const period = { ...CLIMATE_PERIOD }
    let normals: ReadonlyMap<string, ClimateNormal> | null = await this.store.read(
      'era5',
      cell,
      monthDays
    )
    let state: ClimateNormalsState
    if (normals) state = { status: 'ready', source: 'era5', period, cell, pending: false }
    else {
      const asked = this.preparer.request(cell, ip)
      const standIn = await this.power.normals(lat, lon, monthDays, take)
      if (standIn) {
        normals = standIn.normals
        state = {
          status: 'ready',
          source: 'power',
          period,
          cell: standIn.cell,
          pending: asked.status === 'preparing'
        }
      } else
        state =
          asked.status === 'preparing'
            ? asked
            : { status: 'unavailable', retryAt: asked.retryAt.toISOString() }
    }

    const actual = new Map(recent.value.days.map(({ date, ...values }) => [date, values]))
    // Days from the one the data was fetched on are forecasts, also in data a day old.
    const fetchedOn = localDate(recent.fetchedAt, location.utcOffsetSeconds)
    // A new local day shifts every date: no cache may keep the answer past midnight.
    const untilMidnight = Math.floor(
      (Date.parse(today) + 86_400_000 - location.utcOffsetSeconds * 1000 - now.getTime()) / 1000
    )
    return {
      body: {
        location: {
          latitude: location.latitude,
          longitude: location.longitude,
          timezone: location.timezone,
          utcOffsetSeconds: location.utcOffsetSeconds
        },
        normals: state,
        days: dates.map((date) => ({
          date,
          forecast: date >= fetchedOn,
          actual: actual.get(date) ?? NO_VALUES,
          normal: normals?.get(date.slice(5)) ?? null
        })),
        meta: { recentFetchedAt: recent.fetchedAt.toISOString(), stale: recent.stale }
      },
      // Without the final normals the answer changes within minutes: the page asks again.
      cacheControl:
        state.status === 'ready' && !state.pending
          ? cacheControl([recent], now, untilMidnight)
          : NO_STORE
    }
  }
}

/** The local date (YYYY-MM-DD) at `now` for a place `utcOffsetSeconds` from UTC. */
export function localDate(now: Date, utcOffsetSeconds: number): string {
  return new Date(now.getTime() + utcOffsetSeconds * 1000).toISOString().slice(0, 10)
}

/** CLIMATE_PAST_DAYS before `today`, today and CLIMATE_FUTURE_DAYS after, oldest first. */
export function datesAround(today: string): string[] {
  const start = Date.parse(today) - CLIMATE_PAST_DAYS * 86_400_000
  return Array.from({ length: CLIMATE_PAST_DAYS + 1 + CLIMATE_FUTURE_DAYS }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10)
  )
}
