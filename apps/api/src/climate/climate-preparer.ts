import { Logger } from '@nestjs/common'
import { CLIMATE_PERIOD } from '@weatherhub/shared'
import { windowEnd } from '../budget/budget-windows.js'
import { BudgetExhaustedError, type BudgetService } from '../budget/budget.service.js'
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
import { type DailyValues, computeNormals, seriesRange } from './normals.js'

/** New cells a client may have prepared: each takes about 400 of a 4000 budget day. */
export const CLIMATE_LIMITS: NewPlacesLimits = { minute: 2, hour: 5, day: 20 }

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
/** A full queue: ask again after this long. */
export const QUEUE_FULL_PAUSE_MS = 5 * 60_000
/** The longest wait for a budget window, past which the cell is given up: an hour window, with a margin. */
export const MAX_BUDGET_WAIT_MS = 61 * 60_000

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
  private draining: Promise<void> | undefined

  constructor(
    private readonly client: OpenMeteoClient,
    private readonly store: ClimateNormalsStore,
    private readonly budget: BudgetService,
    private readonly quota: ClimateQuota,
    private readonly clock: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      // Unref: a wait for the budget must not keep the process from exiting.
      new Promise((resolve) => setTimeout(resolve, ms).unref())
  ) {}

  /**
   * Asks for the normals of `cell`, which has none yet. A cell new to the
   * queue takes one from `ip`'s ClimateQuota.
   */
  request(cell: ClimateCell, ip: string): PrepareState {
    const key = cellKey(cell)
    const now = this.clock()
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
          if (err instanceof Closed) {
            this.closedUntil = err.until
            // Every cell waiting would fail the same way: their next request says when to come back.
            this.queue.clear()
            this.logger.warn('Climate preparation paused: the budget share is used up')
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

  private async prepare(cell: ClimateCell): Promise<void> {
    const now = new Date(this.clock())
    const { windows } = await this.budget.usage(now)
    if (windows.day.used + CELL_COST > CLIMATE_CEILINGS.day)
      throw new Closed(windowEnd('day', now).getTime())

    const series: DailyValues[] = []
    for (const { start, end } of archiveChunks())
      series.push(...(await this.fetchChunk(cell, start, end)))
    await this.store.write('era5', cell, computeNormals(series))
  }

  /** One chunk; waits for a full minute or hour window, gives up on a longer wait. */
  private async fetchChunk(cell: ClimateCell, start: string, end: string): Promise<DailyValues[]> {
    for (;;) {
      try {
        return await this.client.archiveDaily(cell.latitude, cell.longitude, start, end)
      } catch (err) {
        if (!(err instanceof BudgetExhaustedError)) throw err
        const wait = err.retryAt.getTime() - this.clock()
        if (wait > MAX_BUDGET_WAIT_MS) throw new Closed(err.retryAt.getTime())
        await this.sleep(Math.max(wait, 0))
      }
    }
  }
}

/** No climate cell until `until`. */
class Closed extends Error {
  constructor(readonly until: number) {
    super('Climate preparation closed')
    this.name = 'Closed'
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
