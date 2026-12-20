import { type ClimateNormal, climateNormalSchema } from '@weatherhub/shared'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { climateNormals } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import { MONTH_DAYS } from './normals.js'

export type ClimateSource = 'era5' | 'power'

/** A grid cell, by its centre. */
export interface ClimateCell {
  latitude: number
  longitude: number
}

/** Rows written in one INSERT. */
const BATCH = 122
/** 366 rows of JSON in one transaction: more than a read's STORAGE_TIMEOUT_MS on a busy shared host. */
export const WRITE_TIMEOUT_MS = 10_000

/**
 * The `climate_normals` table. A cell is either complete (366 rows, written
 * in one transaction) or absent. Every failure is a StorageUnavailableError.
 */
export class ClimateNormalsStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS,
    private readonly writeTimeoutMs = WRITE_TIMEOUT_MS
  ) {}

  /**
   * The normals of `monthDays` for the cell, or null when the cell has none.
   * A row that does not parse as a ClimateNormal counts as no normals: the
   * cell is then prepared again and its rows replaced.
   */
  async read(
    source: ClimateSource,
    cell: ClimateCell,
    monthDays: readonly string[]
  ): Promise<Map<string, ClimateNormal> | null> {
    const rows = await withStorageTimeout(
      () =>
        this.db
          .select({ monthDay: climateNormals.monthDay, stats: climateNormals.stats })
          .from(climateNormals)
          .where(
            and(
              eq(climateNormals.source, source),
              eq(climateNormals.cellLat, cell.latitude),
              eq(climateNormals.cellLon, cell.longitude),
              inArray(climateNormals.monthDay, [...new Set(monthDays)])
            )
          ),
      this.timeoutMs
    )
    const normals = new Map<string, ClimateNormal>()
    for (const row of rows) {
      const parsed = climateNormalSchema.safeParse(row.stats)
      if (!parsed.success) return null
      normals.set(row.monthDay, parsed.data)
    }
    return monthDays.every((day) => normals.has(day)) ? normals : null
  }

  /** Replaces the cell's normals with `normals` (all of MONTH_DAYS), at once. */
  async write(
    source: ClimateSource,
    cell: ClimateCell,
    normals: ReadonlyMap<string, ClimateNormal>
  ): Promise<void> {
    const missing = MONTH_DAYS.filter((day) => !normals.has(day))
    if (missing.length > 0) throw new Error(`Normals lack ${missing.length} calendar days`)
    const rows = MONTH_DAYS.map((monthDay) => ({
      source,
      cellLat: cell.latitude,
      cellLon: cell.longitude,
      monthDay,
      stats: normals.get(monthDay)!
    }))
    await withStorageTimeout(
      () =>
        this.db.transaction(async (tx) => {
          for (let i = 0; i < rows.length; i += BATCH) {
            await tx
              .insert(climateNormals)
              .values(rows.slice(i, i + BATCH))
              .onDuplicateKeyUpdate({ set: { stats: sql`VALUES(stats)` } })
          }
        }),
      this.writeTimeoutMs
    )
  }
}
