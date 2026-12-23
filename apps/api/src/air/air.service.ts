import { Injectable, Logger } from '@nestjs/common'
import {
  type AirHour,
  type AirResponse,
  type AirStationsResponse,
  type NearestStation,
  airHourSchema,
  gridKey,
  roundToGrid
} from '@weatherhub/shared'
import { z } from 'zod'
import { type CachePolicy, CachedFetcher } from '../cache/cached-fetcher.js'
import { distanceKm, nearestWithin } from '../geo-places/geometry.js'
import { cacheControl, type Freshness } from '../http/cache-headers.js'
import { isSourceFailure } from '../http/is-source-failure.js'
import { NewPlacesQuota, TooManyNewPlacesError } from '../http/new-places-quota.js'
import { currentRequest } from '../http/request-context.js'
import { MetricsService } from '../observability/metrics.service.js'
import { AIR_HOURS, OpenMeteoClient } from '../open-meteo/open-meteo.client.js'
import { AirStationsService } from './air-stations.service.js'

const HOUR_MS = 3_600_000
/**
 * The model runs once a day over Europe and twice over the world, and an
 * entry holds 48 hours to pick the current one from, so an old one stays
 * right: until 6 hours before its last hour.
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
   * The model at the point for this hour and the nearest GIOŚ station. A part
   * that failed is null; when that leaves nothing, the model's error is thrown.
   */
  async air(lat: number, lon: number): Promise<AirResult<AirResponse>> {
    const [model, station] = await Promise.all([
      this.part(this.model(lat, lon)),
      this.part(this.nearestStation(lat, lon))
    ])
    if ('error' in model && !('value' in station && station.value)) throw model.error

    const now = new Date()
    const parts = [model, station].flatMap((part) => ('error' in part ? [] : [part]))
    return {
      body: {
        model: 'error' in model ? null : model.value,
        station: 'error' in station ? null : station.value
      },
      cacheControl: cacheControl(parts, now, parts.length < 2 ? PARTIAL_MAX_AGE_SECONDS : undefined)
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
      cacheControl: cacheControl([{ freshUntil, stale }], new Date())
    }
  }

  private async model(lat: number, lon: number): Promise<Freshness & { value: AirHour | null }> {
    const { value, freshUntil, stale } = await this.metrics.track(
      'air',
      this.fetcher.get(
        `air:v1:${gridKey(lat, lon)}`,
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
    return {
      value: value.find(({ time }) => Date.parse(time) === hour) ?? null,
      // The next hour has its own values.
      freshUntil: new Date(Math.min(freshUntil.getTime(), hour + HOUR_MS)),
      stale
    }
  }

  private async nearestStation(
    lat: number,
    lon: number
  ): Promise<Freshness & { value: NearestStation | null }> {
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
      freshUntil,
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
