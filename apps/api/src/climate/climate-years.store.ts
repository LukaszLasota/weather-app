import { type ClimateYear, climateYearSchema } from '@weatherhub/shared'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { climateYears } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import type { ClimateCell } from './climate-normals.store.js'

/** The `climate_years` table. Every failure is a StorageUnavailableError. */
export class ClimateYearsStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS
  ) {}

  /** The years of the cell, the oldest first. A row that does not parse counts as not there. */
  async years(cell: ClimateCell): Promise<ClimateYear[]> {
    const rows = await withStorageTimeout(
      () =>
        this.db
          .select({ stats: climateYears.stats })
          .from(climateYears)
          .where(
            and(eq(climateYears.cellLat, cell.latitude), eq(climateYears.cellLon, cell.longitude))
          )
          .orderBy(asc(climateYears.year)),
      this.timeoutMs
    )
    return rows.flatMap((row) => {
      const parsed = climateYearSchema.safeParse(row.stats)
      return parsed.success ? [parsed.data] : []
    })
  }

  /** Keeps the years; one already there is replaced. */
  async save(cell: ClimateCell, years: readonly ClimateYear[]): Promise<void> {
    if (years.length === 0) return
    await withStorageTimeout(
      () =>
        this.db
          .insert(climateYears)
          .values(
            years.map((stats) => ({
              cellLat: cell.latitude,
              cellLon: cell.longitude,
              year: stats.year,
              stats
            }))
          )
          .onDuplicateKeyUpdate({ set: { stats: sql`VALUES(stats)` } }),
      this.timeoutMs
    )
  }
}
