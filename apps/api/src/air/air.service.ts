import { Injectable, Logger } from '@nestjs/common'
import {
  type AirHour,
  type AirResponse,
  type AirStation,
  type AirStationsResponse,
  FORECAST_HOURS,
  type NearestStation,
  airHourSchema,
  gridKey,
  nearPoland,
  roundToGrid
} from '@weatherhub/shared'
import { z } from 'zod'
import { type CachePolicy, CachedFetcher } from '../cache/cached-fetcher.js'
import { distanceKm, nearestWithin } from '../geo-places/geometry.js'
import { cacheControl, type Freshness, NO_STORE } from '../http/cache-headers.js'
import { isSourceFailure } from '../http/is-source-failure.js'
import { NewPlacesQuota, TooManyNewPlacesError } from '../http/new-places-quota.js'
import { currentRequest } from '../http/request-context.js'
import { MetricsService } from '../observability/metrics.service.js'
import { AIR_HOURS, OpenMeteoClient, UpstreamError } from '../open-meteo/open-meteo.client.js'
import { readingsHoldUntil } from '../source-data/measured-at.js'
import { AirStationsService, INDEX_MAX_AGE_MS } from './air-stations.service.js'

const HOUR_MS = 3_600_000
/**
 * The model runs once a day over Europe and twice over the world, and an
 * entry holds 72 hours to pick from, so an old one stays right: the oldest
 * still has the next 30.
 */
export const AIR_POLICY: CachePolicy = { freshMs: 6 * HOUR_MS, staleMs: 36 * HOUR_MS }
/** A station farther than this says little about the air at the place. */
export const NEAREST_STATION_KM = 10
/** How long an answer with a part missing may be cached: it may be back soon. */
const PARTIAL_MAX_AGE_SECONDS = 60

const entrySchema = z.array(airHourSchema).length(AIR_HOURS)

/** The page of a new place asks for its air too: a quota of its own, or it would halve the places. */
export class AirQuota extends NewPlacesQuota {}

export interface AirResult<T> {
  body: T
  cacheControl: string
}

@Injectable()
export class AirService {
  private readonly logger = new Logger(AirService.name)

  constructor(
    private readonly fetcher: CachedFetcher,
    private readonly client: OpenMeteoClient,
    private readonly collected: AirStationsService,
    private readonly quota: AirQuota,
    private readonly metrics: MetricsService
  ) {}

  /**
   * The model at the point from this hour on and the nearest GIOŚ station. A part
   * that failed is null; when that leaves nothing, the model's error is thrown.
   */
  async air(lat: number, lon: number): Promise<AirResult<AirResponse>> {
    const [model, station] = await Promise.all([
      this.part(this.model(lat, lon)),
      this.part(this.nearestStation(lat, lon))
    ])
    if ('error' in model && !('value' in station && station.value)) throw model.error

    // One visitor's limit is no answer for the others.
    const limited = [model, station].some(
      (part) => 'error' in part && part.error instanceof TooManyNewPlacesError
    )
    const now = new Date()
    const parts = [model, station].flatMap((part) => ('error' in part ? [] : [part]))
    return {
      body: {
        model: 'error' in model ? null : model.value.now,
        hours: 'error' in model ? [] : model.value.hours,
        station: 'error' in station ? null : station.value
      },
      cacheControl: limited
        ? NO_STORE
        : cacheControl(parts, now, parts.length < 2 ? PARTIAL_MAX_AGE_SECONDS : undefined)
    }
  }

  /** Every GIOŚ station. */
  async stations(): Promise<AirResult<AirStationsResponse>> {
    const { value, fetchedAt, freshUntil, stale } = await this.metrics.track(
      'airStations',
      this.collected.current()
    )
    return {
      body: { fetchedAt: fetchedAt.toISOString(), stale, stations: value },
      cacheControl: cacheControl([{ freshUntil: whileHold(freshUntil, value), stale }], new Date())
    }
  }

  private async model(
    lat: number,
    lon: number
  ): Promise<Freshness & { value: { now: AirHour; hours: AirResponse['hours'] } }> {
    const { value, freshUntil, stale } = await this.metrics.track(
      'air',
      this.fetcher.get(
        `air:v2:${gridKey(lat, lon)}`,
        entrySchema,
        AIR_POLICY,
        () => this.client.airQuality(roundToGrid(lat), roundToGrid(lon)),
        {
          beforeLoad: () => this.quota.take(currentRequest()?.clientIp ?? 'unknown'),
          label: 'air'
        }
      )
    )
    const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
    const [now, ...next] = value.filter(({ time }) => Date.parse(time) >= hour)
    if (!now || Date.parse(now.time) !== hour) throw new UpstreamError('bad_response')
    return {
      value: {
        now,
        hours: [now, ...next]
          .slice(0, FORECAST_HOURS)
          .map(({ time, europeanAqi }) => ({ time, europeanAqi }))
      },
      // The next hour has its own values.
      freshUntil: new Date(Math.min(freshUntil.getTime(), hour + HOUR_MS)),
      stale
    }
  }

  private async nearestStation(
    lat: number,
    lon: number
  ): Promise<Freshness & { value: NearestStation | null }> {
    // There is none to wait for: how GIOŚ does must not matter to the rest of the world.
    if (!nearPoland(lat, lon)) return { value: null, freshUntil: new Date(8.64e15), stale: false }
    const { value, freshUntil, stale } = await this.metrics.track(
      'airStations',
      this.collected.current()
    )
    const station = nearestWithin(
      value.filter(({ reading }) => reading),
      lat,
      lon,
      NEAREST_STATION_KM
    )
    return {
      value: station && {
        ...station,
        distanceKm: Number(distanceKm(lat, lon, station.latitude, station.longitude).toFixed(1))
      },
      freshUntil: whileHold(freshUntil, station ? [station] : []),
      stale
    }
  }

  /** The part, or why it is missing. Anything but a failure of a source is a bug: thrown. */
  private async part<T>(result: Promise<T>): Promise<T | { error: unknown }> {
    try {
      return await result
    } catch (error) {
      if (!isSourceFailure(error) && !(error instanceof TooManyNewPlacesError)) throw error
      this.logger.debug(`A part of the air is missing: ${(error as Error).name}`)
      return { error }
    }
  }
}

/** `freshUntil`, or sooner: a copy of the answer must not outlive the measurements in it. */
const whileHold = (freshUntil: Date, stations: AirStation[]) =>
  new Date(
    Math.min(
      freshUntil.getTime(),
      readingsHoldUntil(
        stations.map(({ reading }) => reading),
        INDEX_MAX_AGE_MS
      )
    )
  )
