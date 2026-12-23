import { Inject, Injectable, Logger } from '@nestjs/common'
import { type AirStation, airStationSchema } from '@weatherhub/shared'
import { z } from 'zod'
import { CACHE_STORE, type CacheStore } from '../cache/cache-store.js'
import type { CachedResult, CachePolicy } from '../cache/cached-fetcher.js'
import { HeldValue } from '../cache/held-value.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { GiosClient, type GiosStation } from '../gios/gios.client.js'
import { SourceError } from '../http/source-error.js'
import { isCurrent } from '../source-data/measured-at.js'

const HOUR_MS = 3_600_000
/** Collected about once an hour, with a tick and the collecting itself to spare. */
export const STATIONS_POLICY: CachePolicy = { freshMs: 70 * 60_000, staleMs: 6 * HOUR_MS }
/** Stations come and go a few times a year. */
const LIST_POLICY: CachePolicy = { freshMs: 24 * HOUR_MS, staleMs: 7 * 24 * HOUR_MS }
const FAILURE_PAUSE_MS = 60_000
/** GIOŚ publishes the index of an hour within the next two; an older one says little of now. */
export const INDEX_MAX_AGE_MS = 4 * HOUR_MS
/** Each station is a call of its own: at this many at a time all take about 25 s. */
export const CALLS_AT_A_TIME = 6
/** With more calls without an answer than this, and more than a third of all, the source is down. */
export const MAX_FAILED_CALLS = 20
/** With a current index, of the stations that answered; some 210 of 289 had an index on 2026-12-23. */
const FEWEST_WITH_INDEX = 1 / 4

/** The key of the last collection in the cache; a new shape needs a new version. */
export const STATIONS_KEY = 'air-stations:v1'
const storedSchema = z.array(airStationSchema)

interface Collection {
  stations: AirStation[]
  fetchedAt: Date
}

/**
 * The GIOŚ stations with their indexes. GIOŚ gives one station a call, far
 * too slow for a visitor to wait for: an hourly task collects them all, and
 * the routes read the last collection. The database keeps it over restarts.
 */
@Injectable()
export class AirStationsService {
  private readonly logger = new Logger(AirStationsService.name)
  private readonly list: HeldValue<GiosStation[]>
  private last: Collection | undefined

  constructor(
    private readonly client: GiosClient,
    @Inject(CACHE_STORE) private readonly store: CacheStore
  ) {
    this.list = new HeldValue(() => client.stations(), LIST_POLICY, FAILURE_PAUSE_MS)
  }

  /**
   * The last collection, with only the indexes that still hold. Throws a
   * SourceError when there is none, or a StorageUnavailableError when that
   * cannot be known.
   */
  async current(): Promise<CachedResult<AirStation[]>> {
    const outcome = this.last ? 'hit' : 'miss'
    if (!this.last) {
      const stored = await this.stored()
      // Unless a collection has ended meanwhile.
      this.last ??= stored
    }
    const now = Date.now()
    const age = this.last ? now - this.last.fetchedAt.getTime() : Infinity
    if (!this.last || age >= STATIONS_POLICY.freshMs + STATIONS_POLICY.staleMs)
      throw new SourceError('GIOŚ', 'unavailable')
    const { stations, fetchedAt } = this.last
    const stale = age >= STATIONS_POLICY.freshMs
    return {
      value: stations.map((station) =>
        hasCurrent(station, now) ? station : { ...station, reading: null }
      ),
      fetchedAt,
      freshUntil: new Date(fetchedAt.getTime() + STATIONS_POLICY.freshMs),
      stale,
      outcome: stale ? 'stale' : outcome
    }
  }

  /**
   * Asks GIOŚ for every station's index and keeps them. Throws a SourceError
   * when it is worth asking again soon: always when it kept nothing, but also
   * after a collection with few indexes, kept because the last one is no better.
   */
  async collect(): Promise<void> {
    const { value: stations } = await this.list.get()
    const last = this.last ?? (await this.stored().catch(() => undefined))
    const known = new Map(last?.stations.map(({ id, reading }) => [id, reading]))
    const collected: AirStation[] = []
    let failed = 0
    let withIndex = 0
    let reason = ''
    const queue = stations.values()
    let down = false
    const work = async () => {
      for (const station of queue) {
        if (down) return
        try {
          const reading = await this.client.index(station.id)
          const answered = { ...station, reading }
          // An index too old to show is as good as none.
          if (hasCurrent(answered, Date.now())) withIndex++
          collected.push(answered)
        } catch (error) {
          // One station's failure is not another's; it keeps its last index while that holds.
          failed++
          reason = error instanceof Error ? error.message : 'unknown'
          collected.push({ ...station, reading: known.get(station.id) ?? null })
          down ||= failed > MAX_FAILED_CALLS && failed > collected.length / 3
          if (down) throw error
        }
      }
    }
    await Promise.all(Array.from({ length: CALLS_AT_A_TIME }, work))
    if (failed > 0) this.logger.warn(`${failed} stations gave no answer, the last: ${reason}`)
    const answers = collected.length - failed
    const few = withIndex < answers * FEWEST_WITH_INDEX
    const fetchedAt = new Date()
    if (few) {
      this.logger.warn(`Only ${withIndex} of ${answers} answers have a current index`)
      // An hour without indexes is a fault of the source, and must not replace a better one.
      const current = (stations: AirStation[]) =>
        stations.filter((station) => hasCurrent(station, fetchedAt.getTime())).length
      if (withIndex === 0 || current(collected) < current(last?.stations ?? []))
        throw new SourceError('GIOŚ', 'bad_response')
    }

    this.last = { stations: collected.sort((a, b) => a.id - b.id), fetchedAt }
    const freshUntil = new Date(fetchedAt.getTime() + STATIONS_POLICY.freshMs)
    const staleUntil = new Date(freshUntil.getTime() + STATIONS_POLICY.staleMs)
    try {
      await this.store.set(STATIONS_KEY, {
        value: this.last.stations,
        fetchedAt,
        freshUntil,
        staleUntil
      })
    } catch (error) {
      if (!(error instanceof StorageUnavailableError)) throw error
      // Served from memory all the same; only a restart would miss it.
      this.logger.warn('Could not store the air quality stations')
    }
    if (few) throw new SourceError('GIOŚ', 'bad_response')
  }

  private async stored(): Promise<Collection | undefined> {
    const entry = await this.store.get(STATIONS_KEY)
    const parsed = storedSchema.safeParse(entry?.value)
    return entry && parsed.success
      ? { stations: parsed.data, fetchedAt: entry.fetchedAt }
      : undefined
  }
}

const hasCurrent = ({ reading }: AirStation, now: number) =>
  reading !== null && isCurrent(Date.parse(reading.measuredAt), now, INDEX_MAX_AGE_MS)
