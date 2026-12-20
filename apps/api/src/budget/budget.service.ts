import { and, eq, inArray, lt, or, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { upstreamBlock, upstreamBudget } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import {
  BUDGET_LIMITS,
  WINDOW_KINDS,
  type WindowKind,
  windowEnd,
  windowStart
} from './budget-windows.js'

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

/** What the budget holds now, for GET /api/status. */
export interface BudgetUsage {
  windows: Record<WindowKind, { used: number; limit: number }>
  /** The end of a block from a 429 that is still on, else null. */
  blockedUntil: Date | null
}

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
   * when `estimate` more would take any window over its threshold, or over
   * a lower `ceilings` entry (a share of a window, e.g. for the climate
   * normals). `retryAt` is the end of the block or of the full window that
   * ends last: retrying earlier would fail again.
   */
  async reserve(
    estimate: number,
    now: Date,
    ceilings: Partial<Record<WindowKind, number>> = {}
  ): Promise<void> {
    assertCost(estimate)
    const { used, blockedUntil } = await this.read(now)

    let retryAt = blockedUntil ?? undefined
    // Every window, also one without a row yet: an estimate alone can be too big.
    for (const kind of WINDOW_KINDS) {
      // In ten-thousandths, the column's precision, so float sums cannot tip the edge.
      const limit = Math.min(BUDGET_LIMITS[kind], ceilings[kind] ?? Number.POSITIVE_INFINITY)
      if (units(used[kind]) + units(estimate) > units(limit)) {
        const end = windowEnd(kind, now)
        if (!retryAt || end > retryAt) retryAt = end
      }
    }
    if (retryAt) throw new BudgetExhaustedError(retryAt)
  }

  /** The cost spent in the windows that hold `now`, their thresholds, and a block still on. */
  async usage(now: Date): Promise<BudgetUsage> {
    const { used, blockedUntil } = await this.read(now)
    const windows = Object.fromEntries(
      WINDOW_KINDS.map((kind) => [kind, { used: Number(used[kind]), limit: BUDGET_LIMITS[kind] }])
    ) as BudgetUsage['windows']
    return { windows, blockedUntil }
  }

  /** The counters of the windows that hold `now` (as the column's decimal text) and the block. */
  private async read(
    now: Date
  ): Promise<{ used: Record<WindowKind, string>; blockedUntil: Date | null }> {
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
    const used = Object.fromEntries(
      WINDOW_KINDS.map((kind) => [kind, rows.find((row) => row.kind === kind)?.cost ?? '0'])
    ) as Record<WindowKind, string>
    return { used, blockedUntil: block && block.blockedUntil > now ? block.blockedUntil : null }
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
    if (Number.isNaN(until.getTime())) throw new RangeError('until must be a valid date')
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

/**
 * A cost from 0 to the monthly threshold. More than a month's budget in one
 * call means a broken `X-RateLimit-Cost`; the caller should count its
 * estimate instead, and the column could not hold much larger values anyway.
 */
function assertCost(cost: number): void {
  if (!Number.isFinite(cost) || cost < 0 || cost > BUDGET_LIMITS.month)
    throw new RangeError(`cost must be a number from 0 to ${BUDGET_LIMITS.month}`)
}

/** A cost in ten-thousandths, the precision of the `cost` column. */
function units(cost: number | string): number {
  return Math.round(Number(cost) * 10_000)
}
