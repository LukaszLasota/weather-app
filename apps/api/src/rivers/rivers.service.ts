import { Injectable, Logger } from '@nestjs/common'
import type { Gauge, GaugeReading, NearestGaugeResponse, RiversResponse } from '@weatherhub/shared'
import type { CachePolicy } from '../cache/cached-fetcher.js'
import { HeldValue } from '../cache/held-value.js'
import { CountiesService } from '../counties/counties.service.js'
import { distanceKm, nearestWithin } from '../geo-places/geometry.js'
import { cacheControl } from '../http/cache-headers.js'
import { SourceError } from '../http/source-error.js'
import type { MeasuredGauge } from '../imgw/gauges.js'
import { ImgwClient } from '../imgw/imgw.client.js'
import { MetricsService } from '../observability/metrics.service.js'
import { fromFuture, isCurrent, readingsHoldUntil } from '../source-data/measured-at.js'
import { GaugeReadingsStore } from './gauge-readings.store.js'

const HOUR_MS = 3_600_000
/** The gauges measure every 10 minutes. */
export const RIVERS_POLICY: CachePolicy = { freshMs: 10 * 60_000, staleMs: 3 * HOUR_MS }
/** An older measurement says nothing about the river now. */
export const MEASUREMENT_MAX_AGE_MS = 3 * HOUR_MS
/** A nearest gauge farther than this is of no use to the place. */
export const NEAREST_GAUGE_KM = 20
/** How long our own readings are kept. */
export const READINGS_KEPT_MS = 72 * HOUR_MS
/** The readings about a day old change little by little: new ones come once an hour. */
const HISTORY_POLICY: CachePolicy = { freshMs: 20 * 60_000, staleMs: HOUR_MS }
/** After a failed fetch or query the source is left alone for this long. */
const FAILURE_PAUSE_MS = 60_000
/** How long an answer without the changes may be cached, when the database failed. */
const PARTIAL_MAX_AGE_SECONDS = 60

const DAY_MS = 24 * HOUR_MS
/** How far from a day ago a reading may be to compare with. */
const DAY_TOLERANCE_MS = 4 * HOUR_MS

type PlacedGauge = MeasuredGauge & Pick<Gauge, 'voivodeship'>
type History = ReadonlyMap<string, readonly { at: number; level: number }[]>

export interface RiversResult<T> {
  body: T
  cacheControl: string
}

@Injectable()
export class RiversService {
  private readonly logger = new Logger(RiversService.name)
  private readonly gauges: HeldValue<PlacedGauge[]>
  private readonly history: HeldValue<History>

  constructor(
    client: ImgwClient,
    counties: CountiesService,
    private readonly readings: GaugeReadingsStore,
    private readonly metrics: MetricsService
  ) {
    const fetchGauges = async () =>
      (await client.gauges()).map((gauge) => ({
        ...gauge,
        voivodeship: counties.at(gauge.latitude, gauge.longitude)?.voivodeship ?? null
      }))
    this.gauges = new HeldValue(fetchGauges, RIVERS_POLICY, FAILURE_PAUSE_MS)
    this.history = new HeldValue(() => this.readHistory(), HISTORY_POLICY, FAILURE_PAUSE_MS)
  }

  /** Every gauge with both levels. */
  async all(): Promise<RiversResult<RiversResponse>> {
    const { gauges, body, cacheControlFor } = await this.current()
    return { body: { ...body, gauges }, cacheControl: cacheControlFor(gauges) }
  }

  /** The gauge nearest to the point that has a measurement, or else the nearest one. */
  async nearest(lat: number, lon: number): Promise<RiversResult<NearestGaugeResponse>> {
    const { gauges, body, cacheControlFor } = await this.current()
    const nearest =
      nearestWithin(
        gauges.filter(({ reading }) => reading),
        lat,
        lon,
        NEAREST_GAUGE_KM
      ) ?? nearestWithin(gauges, lat, lon, NEAREST_GAUGE_KM)
    const gauge = nearest && {
      ...nearest,
      distanceKm: Number(distanceKm(lat, lon, nearest.latitude, nearest.longitude).toFixed(1))
    }
    return {
      body: { ...body, gauge: gauge ?? null },
      cacheControl: cacheControlFor(gauge ? [gauge] : [])
    }
  }

  /** Stores what the gauges show now, to compare with a day later; drops old readings. */
  async collect(): Promise<void> {
    const { value, stale } = await this.gauges.get()
    // Nothing new to store: the caller should try again.
    if (stale) throw new SourceError('IMGW', 'unavailable')
    await this.readings.save(
      value.flatMap(({ id, measured }) =>
        // One silent for days would come back each hour, only to be deleted.
        measured &&
        !fromFuture(measured.at.getTime(), Date.now()) &&
        Date.now() - measured.at.getTime() < READINGS_KEPT_MS
          ? [{ gaugeId: id, measuredAt: measured.at, level: measured.level }]
          : []
      )
    )
    await this.readings.deleteBefore(new Date(Date.now() - READINGS_KEPT_MS))
  }

  private async current() {
    const [measured, history] = await Promise.all([
      this.metrics.track('rivers', this.gauges.get()),
      // The levels matter more than their change: without the database only it is missing.
      this.history.get().then(
        ({ value }) => value,
        () => null
      )
    ])
    const now = new Date()
    const gauges = measured.value.map((gauge) => toGauge(gauge, history, now))
    return {
      gauges,
      body: { fetchedAt: measured.fetchedAt.toISOString(), stale: measured.stale },
      /** For an answer with the `shown` gauges: a copy must not outlive a measurement in it. */
      cacheControlFor: (shown: Gauge[]) => {
        const holdUntil = readingsHoldUntil(
          shown.map(({ reading }) => reading),
          MEASUREMENT_MAX_AGE_MS
        )
        const untilTooOld = Math.floor((holdUntil - now.getTime()) / 1000)
        return cacheControl(
          [measured],
          now,
          Math.min(untilTooOld, history ? Infinity : PARTIAL_MAX_AGE_SECONDS)
        )
      }
    }
  }

  /** The readings any current measurement may be compared with, by gauge. */
  private async readHistory(): Promise<History> {
    const now = Date.now()
    const oldest = now - MEASUREMENT_MAX_AGE_MS - DAY_MS - DAY_TOLERANCE_MS
    // Also those that will be old enough before the next look.
    const newest = now - DAY_MS + DAY_TOLERANCE_MS + HISTORY_POLICY.freshMs
    const rows = await this.readings.between(new Date(oldest), new Date(newest))
    const history = new Map<string, { at: number; level: number }[]>()
    for (const { gaugeId, measuredAt, level } of rows) {
      const list = history.get(gaugeId) ?? []
      if (list.length === 0) history.set(gaugeId, list)
      list.push({ at: measuredAt.getTime(), level })
    }
    return history
  }
}

function toGauge({ measured, ...gauge }: PlacedGauge, history: History | null, now: Date): Gauge {
  if (!measured || !isCurrent(measured.at.getTime(), now.getTime(), MEASUREMENT_MAX_AGE_MS))
    return { ...gauge, reading: null }
  const reading: GaugeReading = {
    level: measured.level,
    measuredAt: measured.at.toISOString(),
    state:
      measured.level >= gauge.alarmLevel
        ? 'alarm'
        : measured.level >= gauge.warningLevel
          ? 'warning'
          : 'normal',
    change24h: changeSince(measured, history?.get(gauge.id) ?? [])
  }
  return { ...gauge, reading }
}

/** Against the reading closest to a day before the measurement, if one is near enough. */
function changeSince(
  { level, at }: { level: number; at: Date },
  past: readonly { at: number; level: number }[]
): number | null {
  const dayBefore = at.getTime() - DAY_MS
  let closest: { level: number } | null = null
  let shortest = DAY_TOLERANCE_MS
  for (const reading of past) {
    const distance = Math.abs(reading.at - dayBefore)
    if (distance <= shortest) {
      closest = reading
      shortest = distance
    }
  }
  return closest && level - closest.level
}
