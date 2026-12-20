import { Logger } from '@nestjs/common'
import type { ClimateNormal } from '@weatherhub/shared'
import type { ClimateCell, ClimateNormalsStore } from './climate-normals.store.js'
import { TooManyNewPlacesError } from '../http/new-places-quota.js'
import { IncompleteSeriesError, computeNormals, seriesRange } from './normals.js'
import { type PowerClient, powerCell } from './power.client.js'

/** New NASA POWER cells fetched at most per UTC hour, by all clients together. */
export const POWER_CELLS_PER_HOUR = 60
/** A cell whose fetch failed is not tried again for this long. */
export const POWER_FAILURE_PAUSE_MS = 10 * 60_000
/** A cell whose data lacks too much (it will not change soon) waits a day. */
export const POWER_INCOMPLETE_PAUSE_MS = 24 * 3_600_000
/** Fetches at once: each holds about 1 MB of JSON and its 11,000 days in a 128 MB heap. */
export const POWER_CONCURRENCY = 2

const HOUR_MS = 3_600_000

/**
 * The stand-in normals from NASA POWER, for a point whose ERA5 cell is not
 * ready. A cell is fetched once (30 years in one request, a few seconds)
 * and kept for good in the same table, source `power`. Never throws: no
 * stand-in is no worse than before.
 */
export class PowerNormals {
  private readonly logger = new Logger(PowerNormals.name)
  private readonly inFlight = new Map<string, Promise<Map<string, ClimateNormal> | null>>()
  private readonly paused = new Map<string, number>()
  private hour = { start: 0, count: 0 }

  constructor(
    private readonly client: PowerClient,
    private readonly store: ClimateNormalsStore,
    private readonly clock: () => number = () => Date.now(),
    private readonly cellsPerHour = POWER_CELLS_PER_HOUR
  ) {}

  /**
   * The cell holding the point and its normals of `monthDays`, or null. A
   * cell not stored yet is fetched, if `take` (the client's quota; it
   * throws when used up) and POWER_CELLS_PER_HOUR allow.
   */
  async normals(
    lat: number,
    lon: number,
    monthDays: readonly string[],
    take: () => void
  ): Promise<{ cell: ClimateCell; normals: ReadonlyMap<string, ClimateNormal> } | null> {
    const cell = powerCell(lat, lon)
    try {
      const stored = await this.store.read('power', cell, monthDays)
      if (stored) return { cell, normals: stored }
      const fetched = await this.fetch(cell, take)
      return fetched ? { cell, normals: fetched } : null
    } catch (err) {
      // The client's limit is not a failure of the source.
      if (err instanceof TooManyNewPlacesError) return null
      this.logger.warn(
        `NASA POWER normals unavailable: ${err instanceof Error ? err.name : 'error'}`
      )
      return null
    }
  }

  /** Fetches, computes and stores a cell once, however many requests ask for it meanwhile. */
  private fetch(cell: ClimateCell, take: () => void): Promise<Map<string, ClimateNormal> | null> {
    const key = `${cell.latitude}:${cell.longitude}`
    const running = this.inFlight.get(key)
    if (running) return running
    if (this.inFlight.size >= POWER_CONCURRENCY) return Promise.resolve(null)
    const now = this.clock()
    for (const [k, until] of this.paused) if (until <= now) this.paused.delete(k)
    if (this.paused.has(key)) return Promise.resolve(null)
    const hourStart = now - (now % HOUR_MS)
    if (this.hour.start !== hourStart) this.hour = { start: hourStart, count: 0 }
    if (this.hour.count >= this.cellsPerHour) return Promise.resolve(null)
    take()
    this.hour.count++

    const { start, end } = seriesRange()
    const load = (async () => {
      try {
        const normals = computeNormals(await this.client.daily(cell, start, end))
        await this.store.write('power', cell, normals)
        return normals
      } catch (err) {
        const pause =
          err instanceof IncompleteSeriesError ? POWER_INCOMPLETE_PAUSE_MS : POWER_FAILURE_PAUSE_MS
        this.paused.set(key, this.clock() + pause)
        throw err
      } finally {
        this.inFlight.delete(key)
      }
    })()
    this.inFlight.set(key, load)
    return load
  }
}
