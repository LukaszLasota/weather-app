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

type Reading = AirStation['reading']

interface Collection {
  stations: AirStation[]
  fetchedAt: Date
  /** Its `fetchedAt` when it has few indexes: then it is stale from the start. */
  freshUntil: Date
  staleUntil: Date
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
    if (!this.last || now >= this.last.staleUntil.getTime())
      throw new SourceError('GIOŚ', 'unavailable')
    const { stations, fetchedAt, freshUntil } = this.last
    const stale = now >= freshUntil.getTime()
    return {
      value: stations.map((station) =>
        isNow(station.reading, now) ? station : { ...station, reading: null }
      ),
      fetchedAt,
      freshUntil,
      stale,
      outcome: stale ? 'stale' : outcome
    }
  }

  /**
   * Asks GIOŚ for every station's index and keeps them. Throws a SourceError
   * when it is worth asking again soon: always when it kept nothing, but also
   * after it kept few indexes, as of a source coming back.
   */
  async collect(): Promise<void> {
    const { value: stations } = await this.list.get()
    const answers = await this.ask(stations)
    const fetchedAt = new Date()
    const now = fetchedAt.getTime()
    // An index too old to show is as good as none.
    const withIndex = [...answers.values()].filter((reading) => isNow(reading, now)).length
    const few = withIndex < answers.size * FEWEST_WITH_INDEX
    if (few) {
      this.logger.warn(`Only ${withIndex} of ${answers.size} answers have a current index`)
      if (withIndex === 0) throw new SourceError('GIOŚ', 'bad_response')
    }

    // What the last collection had, or null when the database does not say. The
    // few must not take its place then: it may have more.
    const last = this.last ?? (await this.stored().catch(() => null))
    if (few && last === null) throw new SourceError('GIOŚ', 'bad_response')
    const known = new Map(last?.stations.map(({ id, reading }) => [id, reading]))
    const collected = stations.map((station): AirStation => {
      const reading = answers.get(station.id)
      // One station's failure is not another's; it keeps its last index while
      // that holds. So does one without an index, when that is the source's fault.
      const missed = reading === undefined || (few && !isNow(reading, now))
      return { ...station, reading: (missed ? known.get(station.id) : reading) ?? null }
    })
    const freshUntil = new Date(now + (few ? 0 : STATIONS_POLICY.freshMs))
    const staleUntil = new Date(now + STATIONS_POLICY.freshMs + STATIONS_POLICY.staleMs)
    this.last = {
      stations: collected.sort((a, b) => a.id - b.id),
      fetchedAt,
      freshUntil,
      staleUntil
    }
    try {
      const { stations: value, ...times } = this.last
      await this.store.set(STATIONS_KEY, { value, ...times })
    } catch (error) {
      if (!(error instanceof StorageUnavailableError)) throw error
      // Served from memory all the same; only a restart would miss it.
      this.logger.warn('Could not store the air quality stations')
    }
    if (few) throw new SourceError('GIOŚ', 'bad_response')
  }

  /** The index of each station that answered. Throws when so many do not that GIOŚ must be down. */
  private async ask(stations: readonly GiosStation[]): Promise<Map<number, Reading>> {
    const answers = new Map<number, Reading>()
    let failed = 0
    let reason = ''
    let down = false
    const queue = stations.values()
    const work = async () => {
      for (const { id } of queue) {
        if (down) return
        try {
          answers.set(id, await this.client.index(id))
        } catch (error) {
          failed++
          reason = error instanceof Error ? error.message : 'unknown'
          down ||= failed > MAX_FAILED_CALLS && failed > (answers.size + failed) / 3
          if (down) throw error
        }
      }
    }
    await Promise.all(Array.from({ length: CALLS_AT_A_TIME }, work))
    if (failed > 0) this.logger.warn(`${failed} stations gave no answer, the last: ${reason}`)
    return answers
  }

  private async stored(): Promise<Collection | undefined> {
    const entry = await this.store.get(STATIONS_KEY)
    const parsed = storedSchema.safeParse(entry?.value)
    if (!entry || !parsed.success) return undefined
    const { fetchedAt, freshUntil, staleUntil } = entry
    return { stations: parsed.data, fetchedAt, freshUntil, staleUntil }
  }
}

const isNow = (reading: Reading, now: number) =>
  reading !== null && isCurrent(Date.parse(reading.measuredAt), now, INDEX_MAX_AGE_MS)
