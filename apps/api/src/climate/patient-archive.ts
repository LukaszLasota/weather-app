import { BudgetExhaustedError } from '../budget/budget.service.js'
import type { OpenMeteoClient } from '../open-meteo/open-meteo.client.js'
import type { ClimateCell } from './climate-normals.store.js'
import type { DailyValues } from './normals.js'

/**
 * The longest wait for a full budget window: a minute, with a margin. A
 * longer one (a full hour, a block after a 429) closes the queue until then.
 */
const MAX_BUDGET_WAIT_MS = 65_000
/** All the waits of one cell together, past which the queue closes for a while. */
const MAX_CELL_WAIT_MS = 5 * 60_000
/** A full queue, or a cell that waited too long: ask again after this long. */
export const QUEUE_FULL_PAUSE_MS = 5 * 60_000

/** How long a preparation may wait for the budget: once, and for one cell in all. */
export interface PrepareWaits {
  budgetMs: number
  cellMs: number
}
/** The API's queue: a request is waiting for the answer. */
export const API_WAITS: PrepareWaits = { budgetMs: MAX_BUDGET_WAIT_MS, cellMs: MAX_CELL_WAIT_MS }
/** The nightly fill: nobody waits, so it waits out a full hour too. */
export const FILL_WAITS: PrepareWaits = { budgetMs: 61 * 60_000, cellMs: 2 * 3_600_000 }

/** Tries of a failed archive call or write before the cell counts as failed. */
const TRIES = 2
const RETRY_DELAY_MS = 5_000

/** No climate cell until `until`. */
export class ClimateClosedError extends Error {
  constructor(readonly until: number) {
    super('Climate preparation closed')
    this.name = 'ClimateClosedError'
  }
}

/** Archive days read in the background: waits for the call budget, and tries a failure once more. */
export class PatientArchive {
  constructor(
    private readonly client: Pick<OpenMeteoClient, 'archiveDaily'>,
    private readonly clock: () => number,
    private readonly sleep: (ms: number) => Promise<void>,
    private readonly waits: PrepareWaits
  ) {}

  /**
   * The days of `cell` from `start` to `end`. Waits for a full window; a
   * longer wait than `waits` allows, once or for the cell in all (`waited`,
   * kept by the caller), is a ClimateClosedError. A failed call is tried
   * once more.
   */
  async days(
    cell: ClimateCell,
    start: string,
    end: string,
    waited: { ms: number },
    fields?: string
  ): Promise<DailyValues[]> {
    for (;;) {
      try {
        return await this.retry(() =>
          this.client.archiveDaily(cell.latitude, cell.longitude, start, end, fields)
        )
      } catch (err) {
        if (!(err instanceof BudgetExhaustedError)) throw err
        const wait = Math.max(err.retryAt.getTime() - this.clock(), 0)
        if (wait > this.waits.budgetMs) throw new ClimateClosedError(err.retryAt.getTime())
        if (waited.ms + wait > this.waits.cellMs)
          throw new ClimateClosedError(this.clock() + QUEUE_FULL_PAUSE_MS)
        waited.ms += wait
        await this.sleep(wait)
      }
    }
  }

  /** `fn`, tried again once after an error other than a budget refusal. */
  async retry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn()
      } catch (err) {
        if (err instanceof BudgetExhaustedError || attempt >= TRIES) throw err
        await this.sleep(RETRY_DELAY_MS)
      }
    }
  }
}
