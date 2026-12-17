import { and, eq, inArray, lt, or, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { upstreamBlock, upstreamBudget } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import { BUDGET_LIMITS, WINDOW_KINDS, windowEnd, windowStart } from './budget-windows.js'

/** No call to Open-Meteo until `retryAt`: a window is full or a 429 set a block. */
export class BudgetExhaustedError extends Error {
  constructor(readonly retryAt: Date) {
    super('Upstream call budget exhausted')
    this.name = 'BudgetExhaustedError'
  }
}

/** Minute and hour counters are only needed while their window lasts. */
const SHORT_RETENTION_MS = 2 * 86_400_000
/** Day and month counters stay two months, for a look back at usage. */
const LONG_RETENTION_MONTHS = 2
const BLOCK_ROW_ID = 1

/**
 * Counts the cost of Open-Meteo calls in the minute, hour, day and month
 * windows of `upstream_budget`, and keeps the block a 429 sets in
 * `upstream_block`. Every query has the storage time limit, so a database
 * that is down or hung gives a StorageUnavailableError: callers then do not
 * call the source (fail closed).
 *
 * `reserve` checks and `record` spends, without a lock between them, so
 * parallel requests can overshoot a threshold by a few calls. With one
 * process and the thresholds at half of Open-Meteo's limits that is fine.
 */
export class BudgetService {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS
  ) {}

  /**
   * Throws BudgetExhaustedError when a block from a 429 lasts past `now`, or
   * when `estimate` more would take any window over its threshold. `retryAt`
   * is the end of the block or of the full window that ends last: retrying
   * earlier would fail again.
   */
  async reserve(estimate: number, now: Date): Promise<void> {
    assertCost(estimate)
    const [rows, [block]] = await withStorageTimeout(
      () =>
        Promise.all([
          this.db
            .select({ kind: upstreamBudget.windowKind, cost: upstreamBudget.cost })
            .from(upstreamBudget)
            .where(
              or(
                ...WINDOW_KINDS.map((kind) =>
                  and(
                    eq(upstreamBudget.windowKind, kind),
                    eq(upstreamBudget.windowStart, windowStart(kind, now))
                  )
                )
              )
            ),
          this.db
            .select({ blockedUntil: upstreamBlock.blockedUntil })
            .from(upstreamBlock)
            .where(eq(upstreamBlock.id, BLOCK_ROW_ID))
            .limit(1)
        ]),
      this.timeoutMs
    )

    let retryAt = block && block.blockedUntil > now ? block.blockedUntil : undefined
    for (const { kind, cost } of rows) {
      if (Number(cost) + estimate > BUDGET_LIMITS[kind]) {
        const end = windowEnd(kind, now)
        if (!retryAt || end > retryAt) retryAt = end
      }
    }
    if (retryAt) throw new BudgetExhaustedError(retryAt)
  }

  /** Adds `cost` to the four windows that hold `now`. */
  async record(cost: number, now: Date): Promise<void> {
    assertCost(cost)
    // The column keeps four decimals; Open-Meteo's costs have more.
    const amount = cost.toFixed(4)
    await withStorageTimeout(
      () =>
        this.db
          .insert(upstreamBudget)
          .values(
            WINDOW_KINDS.map((kind) => ({
              windowKind: kind,
              windowStart: windowStart(kind, now),
              cost: amount
            }))
          )
          .onDuplicateKeyUpdate({
            set: { cost: sql`${upstreamBudget.cost} + VALUES(${upstreamBudget.cost})` }
          }),
      this.timeoutMs
    )
  }

  /** No calls until `until`. A longer block already in place stays. */
  async block(until: Date): Promise<void> {
    await withStorageTimeout(
      () =>
        this.db
          .insert(upstreamBlock)
          .values({ id: BLOCK_ROW_ID, blockedUntil: until })
          .onDuplicateKeyUpdate({
            set: {
              blockedUntil: sql`GREATEST(${upstreamBlock.blockedUntil}, VALUES(${upstreamBlock.blockedUntil}))`
            }
          }),
      this.timeoutMs
    )
  }

  /**
   * Deletes old counters, at most `limit` rows a call: minute and hour rows
   * after two days, day and month rows from before the month two months
   * back. Returns how many rows went.
   */
  async cleanup(now: Date, limit = 10_000): Promise<number> {
    const shortBefore = new Date(now.getTime() - SHORT_RETENTION_MS)
    const longBefore = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - LONG_RETENTION_MONTHS, 1)
    )
    const [result] = await withStorageTimeout(
      () =>
        this.db
          .delete(upstreamBudget)
          .where(
            or(
              and(
                inArray(upstreamBudget.windowKind, ['minute', 'hour']),
                lt(upstreamBudget.windowStart, shortBefore)
              ),
              lt(upstreamBudget.windowStart, longBefore)
            )
          )
          .limit(limit),
      this.timeoutMs
    )
    return result.affectedRows
  }
}

function assertCost(cost: number): void {
  if (!Number.isFinite(cost) || cost < 0) throw new RangeError('cost must be a finite number >= 0')
}
