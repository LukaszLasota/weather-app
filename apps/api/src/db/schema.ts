// Read by drizzle-kit as well as by the API: no relative imports here, because
// drizzle-kit loads this file without NodeNext's `.js` resolution.
import {
  char,
  datetime,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  tinyint,
  varchar
} from 'drizzle-orm/mysql-core'

/**
 * Cached upstream responses. The key is a sha256 of the logical key: the
 * database collation (utf8mb4_general_ci) ignores case and accents, so the
 * logical key itself would make "Łódź" and "Lodz" one row.
 */
export const cacheEntries = mysqlTable(
  'cache_entries',
  {
    keyHash: char('key_hash', { length: 64 }).primaryKey(),
    /** The logical key, for reading the table by hand; never looked up. */
    cacheKey: varchar('cache_key', { length: 255 }).notNull(),
    value: json('value').notNull(),
    fetchedAt: datetime('fetched_at', { mode: 'date', fsp: 3 }).notNull(),
    freshUntil: datetime('fresh_until', { mode: 'date', fsp: 3 }).notNull(),
    staleUntil: datetime('stale_until', { mode: 'date', fsp: 3 }).notNull()
  },
  (table) => [index('cache_entries_stale_until_idx').on(table.staleUntil)]
)

/** Estimated Open-Meteo cost per rate-limit window (one row per window). */
export const upstreamBudget = mysqlTable(
  'upstream_budget',
  {
    windowKind: mysqlEnum('window_kind', ['minute', 'hour', 'day', 'month']).notNull(),
    windowStart: datetime('window_start', { mode: 'date' }).notNull(),
    cost: decimal('cost', { precision: 12, scale: 4 }).notNull().default('0')
  },
  (table) => [primaryKey({ columns: [table.windowKind, table.windowStart] })]
)

/** Set after a 429 from Open-Meteo: no upstream calls until `blocked_until`. Always row 1. */
export const upstreamBlock = mysqlTable('upstream_block', {
  id: tinyint('id').primaryKey(),
  blockedUntil: datetime('blocked_until', { mode: 'date', fsp: 3 }).notNull()
})

/**
 * Populated places from GeoNames (cities500 and every place in Poland), for
 * the place nearest to a point. Filled by dist/geonames-import.js, not by the
 * API; names in Polish or English come from the place lookup by id.
 */
export const geoPlaces = mysqlTable(
  'geo_places',
  {
    /** The GeoNames id, the same as the place lookup's. */
    id: int('id', { unsigned: true }).primaryKey(),
    /**
     * The place a point near this one is named after: the row itself, or
     * for a part of a Polish city with powiat rights, the city.
     */
    shownId: int('shown_id', { unsigned: true }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    countryCode: char('country_code', { length: 2 }).notNull(),
    latitude: decimal('latitude', { precision: 7, scale: 5, mode: 'number' }).notNull(),
    longitude: decimal('longitude', { precision: 8, scale: 5, mode: 'number' }).notNull()
  },
  (table) => [index('geo_places_lat_lon_idx').on(table.latitude, table.longitude)]
)
