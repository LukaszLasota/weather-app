import { sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import type { GeoPlaceRow } from './geonames.js'

/** Rows per INSERT: 7 parameters each, far below the 65,535 placeholder limit. */
const BATCH = 2000
/** Fewer rows than this means a broken download, not the world's places. */
export const MIN_ROWS = 1000

const NEXT = 'geo_places_next'
const OLD = 'geo_places_old'

export type ImportResult = { status: 'skipped' } | { status: 'imported'; rows: number }

/**
 * Loads the places from `sources` (each id once; the first source wins) into
 * a work table, each named after itself, except the places of a Polish city
 * with powiat rights: they are named after the city, the place of that city
 * with the most people (held back until every row is read). Then the work
 * table replaces `geo_places` in one RENAME TABLE, so a
 * reader sees the old rows or the new ones, never half. With `ifEmpty`, a
 * table that already has rows with populations is left alone (the deploy's
 * first fill, and the refill after the population column came).
 * Too few rows (MIN_ROWS) fails the import and keeps the old table.
 */
export async function importGeoPlaces(
  db: MySql2Database,
  sources: AsyncIterable<GeoPlaceRow>[],
  { ifEmpty = false, minRows = MIN_ROWS }: { ifEmpty?: boolean; minRows?: number } = {}
): Promise<ImportResult> {
  // Left over by an import killed before its own cleanup (a timeout, say):
  // dropped even when --if-empty skips, or no deploy would ever drop them.
  // Imports run one at a time (geonames-import.ts), so neither is in use.
  await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(OLD)}`)
  await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(NEXT)}`)
  if (ifEmpty) {
    const [rows] = await db.execute(sql`SELECT 1 FROM geo_places WHERE population > 0 LIMIT 1`)
    if ((rows as unknown as unknown[]).length > 0) return { status: 'skipped' }
  }
  await db.execute(sql`CREATE TABLE ${sql.identifier(NEXT)} LIKE geo_places`)
  try {
    const seen = new Set<number>()
    /** Rows of cities with powiat rights, and each city (its most populous place). */
    const held: GeoPlaceRow[] = []
    const cities = new Map<string, GeoPlaceRow>()
    let batch: { row: GeoPlaceRow; shownId: number }[] = []
    const flush = async () => {
      if (batch.length === 0) return
      const values = batch.map(
        ({ row: r, shownId }) =>
          sql`(${r.id}, ${shownId}, ${r.name}, ${r.countryCode}, ${r.latitude}, ${r.longitude}, ${r.population})`
      )
      await db.execute(
        sql`INSERT INTO ${sql.identifier(NEXT)}
          (id, shown_id, name, country_code, latitude, longitude, population)
          VALUES ${sql.join(values, sql`, `)}`
      )
      batch = []
    }
    const add = async (row: GeoPlaceRow, shownId: number) => {
      batch.push({ row, shownId })
      if (batch.length === BATCH) await flush()
    }
    for (const source of sources) {
      for await (const row of source) {
        if (seen.has(row.id)) continue
        seen.add(row.id)
        if (row.cityKey === null) {
          await add(row, row.id)
          continue
        }
        held.push(row)
        const city = cities.get(row.cityKey)
        if (!city || row.population > city.population) cities.set(row.cityKey, row)
      }
    }
    for (const row of held) await add(row, cities.get(row.cityKey!)!.id)
    await flush()
    if (seen.size < minRows) throw Object.assign(new Error(), { code: 'too_few_rows' })
    await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(OLD)}`)
    await db.execute(
      sql`RENAME TABLE geo_places TO ${sql.identifier(OLD)}, ${sql.identifier(NEXT)} TO geo_places`
    )
    await db.execute(sql`DROP TABLE ${sql.identifier(OLD)}`)
    return { status: 'imported', rows: seen.size }
  } finally {
    await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(NEXT)}`)
  }
}
