import { Logger } from '@nestjs/common'
import { CLIMATE_PERIOD } from '@weatherhub/shared'
import { windowEnd } from '../budget/budget-windows.js'
import type { BudgetService } from '../budget/budget.service.js'
import {
  type NewPlacesLimits,
  NewPlacesQuota,
  TooManyNewPlacesError
} from '../http/new-places-quota.js'
import {
  CLIMATE_CEILINGS,
  type OpenMeteoClient,
  dailyCallCost
} from '../open-meteo/open-meteo.client.js'
import type { ClimateCell, ClimateNormalsStore } from './climate-normals.store.js'
import { type DailyValues, MONTH_DAYS, computeNormals, seriesRange } from './normals.js'
import {
  API_WAITS,
  ClimateClosedError,
  PatientArchive,
  type PrepareWaits,
  QUEUE_FULL_PAUSE_MS
} from './patient-archive.js'

/**
 * New cells a client may have prepared: each takes about 400, so an hour's
 * share holds 3 and a day's about 10.
 */
export const CLIMATE_LIMITS: NewPlacesLimits = { minute: 2, hour: 3, day: 10 }

/** The per-client quota of new climate cells (its own provider, apart from NewPlacesQuota). */
export class ClimateQuota extends NewPlacesQuota {
  constructor(limits: NewPlacesLimits = CLIMATE_LIMITS, clock?: () => number) {
    super(limits, clock)
  }
}

/** Cells waiting at most, the one being prepared included. */
export const MAX_QUEUED = 20
/** A cell whose preparation failed is not tried again for this long. */
export const FAILURE_PAUSE_MS = 10 * 60_000
const YEARS_PER_CHUNK = 5

/**
 * The archive calls for one cell: CLIMATE_PERIOD in parts of five years,
 * the first and last with the window's days before and after. One call of
 * 30 years would cost about 390, over the 150 a minute climate may take.
 */
export function archiveChunks(): { start: string; end: string }[] {
  const { start, end } = seriesRange()
  const chunks: { start: string; end: string }[] = []
  for (let year: number = CLIMATE_PERIOD.from; year <= CLIMATE_PERIOD.to; year += YEARS_PER_CHUNK) {
    const last = Math.min(year + YEARS_PER_CHUNK - 1, CLIMATE_PERIOD.to)
    chunks.push({
      start: year === CLIMATE_PERIOD.from ? start : `${year}-01-01`,
      end: last === CLIMATE_PERIOD.to ? end : `${last}-12-31`
    })
  }
  return chunks
}

const DAY_MS = 86_400_000
const FIELDS = 5
/** The estimated cost of a whole cell (about 392). */
export const CELL_COST = archiveChunks().reduce(
  (sum, { start, end }) =>
    sum + dailyCallCost(Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1, FIELDS),
  0
)

/** What a request for a cell without normals gets. */
export type PrepareState = { status: 'preparing' } | { status: 'unavailable'; retryAt: Date }

/**
 * Prepares the normals of cells in the background, one cell at a time, in
 * the order asked for: archiveChunks() from the source, then the 366 rows
 * at once. Kept in memory: a restart drops the queue and a half-prepared
 * cell, and the next request for it starts again.
 */
export class ClimatePreparer {
  private readonly logger = new Logger(ClimatePreparer.name)
  private readonly queue = new Map<string, ClimateCell>()
  /** Cells whose preparation failed, until they may be tried again. */
  private readonly paused = new Map<string, number>()
  /** No new cell until then: the day's share is used up, or the source blocked us. */
  private closedUntil = 0
  private lastSweep = Number.NEGATIVE_INFINITY
  private draining: Promise<void> | undefined
  private readonly archive: PatientArchive

  constructor(
    client: OpenMeteoClient,
    private readonly store: ClimateNormalsStore,
    private readonly budget: BudgetService,
    private readonly quota: ClimateQuota,
    private readonly clock: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      // Unref: a wait for the budget must not keep the process from exiting.
      new Promise((resolve) => setTimeout(resolve, ms).unref()),
    private readonly waits: PrepareWaits = API_WAITS
  ) {
    this.archive = new PatientArchive(client, clock, sleep, waits)
  }

  /**
   * Asks for the normals of `cell`, which has none yet. A cell new to the
   * queue takes one from `ip`'s ClimateQuota.
   */
  request(cell: ClimateCell, ip: string): PrepareState {
    const key = cellKey(cell)
    const now = this.clock()
    this.sweepPaused(now)
    if (this.queue.has(key)) return { status: 'preparing' }
    const pausedUntil = this.paused.get(key)
    if (pausedUntil !== undefined && pausedUntil > now) return unavailable(pausedUntil)
    if (this.closedUntil > now) return unavailable(this.closedUntil)
    if (this.queue.size >= MAX_QUEUED) return unavailable(now + QUEUE_FULL_PAUSE_MS)
    try {
      this.quota.take(ip)
    } catch (err) {
      if (err instanceof TooManyNewPlacesError) return unavailable(err.retryAt.getTime())
      throw err
    }
    this.paused.delete(key)
    this.queue.set(key, cell)
    this.draining ??= this.drain()
    return { status: 'preparing' }
  }

  /** Drops pauses that have ended, at most once a minute, so the map stays small. */
  private sweepPaused(now: number): void {
    if (now - this.lastSweep < 60_000) return
    this.lastSweep = now
    for (const [key, until] of this.paused) if (until <= now) this.paused.delete(key)
  }

  /** How many failed cells are paused (for tests). */
  get pausedCount(): number {
    return this.paused.size
  }

  /** Resolves when the queue is empty (for tests and shutdown). */
  async idle(): Promise<void> {
    while (this.draining) await this.draining
  }

  /** How many cells are queued, the one being prepared included (for the status page). */
  get size(): number {
    return this.queue.size
  }

  /**
   * Prepares the queued cells in order. Clears `draining` in the same step
   * as it finds the queue empty, so a cell queued later starts a new drain.
   */
  private async drain(): Promise<void> {
    try {
      for (let next = first(this.queue); next; next = first(this.queue)) {
        const [key, cell] = next
        try {
          await this.prepare(cell)
        } catch (err) {
          if (err instanceof ClimateClosedError) {
            this.closedUntil = err.until
            // Every cell waiting would fail the same way: their next request says when to come back.
            this.queue.clear()
            this.logger.warn('Climate preparation paused: the budget share is used up for now')
            return
          }
          this.paused.set(key, this.clock() + FAILURE_PAUSE_MS)
          this.logger.warn(`Climate preparation of a cell failed: ${errorName(err)}`)
        } finally {
          this.queue.delete(key)
        }
      }
    } finally {
      this.draining = undefined
    }
  }

  /**
   * Prepares `cell` now, outside the queue (the nightly fill). False when it
   * already had normals. Throws ClimateClosedError when the budget share
   * does not allow it within the waits allowed.
   */
  async prepareCell(cell: ClimateCell): Promise<boolean> {
    return this.prepare(cell)
  }

  private async prepare(cell: ClimateCell): Promise<boolean> {
    // A request may have queued the cell again just as its rows were written.
    // Every day: a row that does not parse counts as none, and the cell is written again.
    if (await this.archive.retry(() => this.store.read('era5', cell, MONTH_DAYS))) return false
    // Start only a cell the windows can hold whole: a cell cut off midway is wasted.
    // A full day closes; a full hour is waited for when the wait is allowed.
    for (;;) {
      const now = new Date(this.clock())
      const { windows } = await this.budget.usage(now)
      if (windows.day.used + CELL_COST > CLIMATE_CEILINGS.day)
        throw new ClimateClosedError(windowEnd('day', now).getTime())
      if (windows.hour.used + CELL_COST <= CLIMATE_CEILINGS.hour) break
      const until = windowEnd('hour', now).getTime()
      if (until - now.getTime() > this.waits.budgetMs) throw new ClimateClosedError(until)
      await this.sleep(until - now.getTime())
    }

    const waited = { ms: 0 }
    const series: DailyValues[] = []
    for (const { start, end } of archiveChunks())
      series.push(...(await this.archive.days(cell, start, end, waited)))
    const normals = computeNormals(series)
    await this.archive.retry(() => this.store.write('era5', cell, normals))
    return true
  }
}

function first<K, V>(map: Map<K, V>): [K, V] | undefined {
  return map.entries().next().value
}

function cellKey(cell: ClimateCell): string {
  return `${cell.latitude.toFixed(2)}:${cell.longitude.toFixed(2)}`
}

function unavailable(retryAt: number): PrepareState {
  return { status: 'unavailable', retryAt: new Date(retryAt) }
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : typeof err
}
