import { and, gte, lt, lte, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { gaugeReadings } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'

/** What a gauge showed at one time, in cm. */
export interface StoredReading {
  gaugeId: string
  measuredAt: Date
  level: number
}

/** The `gauge_readings` table: IMGW gives only the last measurement, so we keep our own past. */
export class GaugeReadingsStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS
  ) {}

  /** Keeps the readings; one already there gets its new level (IMGW corrects some). */
  async save(readings: readonly StoredReading[]): Promise<void> {
    if (readings.length === 0) return
    await withStorageTimeout(
      () =>
        this.db
          .insert(gaugeReadings)
          .values([...readings])
          .onDuplicateKeyUpdate({ set: { level: sql`VALUES(level_cm)` } }),
      this.timeoutMs
    )
  }

  /** Every gauge's readings measured from `from` to `to`, both included. */
  between(from: Date, to: Date): Promise<StoredReading[]> {
    return withStorageTimeout(
      () =>
        this.db
          .select()
          .from(gaugeReadings)
          .where(and(gte(gaugeReadings.measuredAt, from), lte(gaugeReadings.measuredAt, to))),
      this.timeoutMs
    )
  }

  async deleteBefore(time: Date): Promise<void> {
    await withStorageTimeout(
      () => this.db.delete(gaugeReadings).where(lt(gaugeReadings.measuredAt, time)),
      this.timeoutMs
    )
  }
}
