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
  smallint,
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
    longitude: decimal('longitude', { precision: 8, scale: 5, mode: 'number' }).notNull(),
    /** People, from GeoNames (0 when unknown); orders the nightly climate fill. */
    population: int('population', { unsigned: true }).notNull().default(0)
  },
  (table) => [index('geo_places_lat_lon_idx').on(table.latitude, table.longitude)]
)

/**
 * Climate normals 1991–2020 of a grid cell, one row per calendar day (366
 * rows a cell, all written at once). `stats` is a ClimateNormal from
 * @weatherhub/shared. The period never changes, so rows never expire.
 */
export const climateNormals = mysqlTable(
  'climate_normals',
  {
    /** `era5`: ERA5 from Open-Meteo, cells of 0.25°; `power`: NASA POWER, ½° × ⅝°. */
    source: varchar('source', { length: 8 }).notNull(),
    /** The cell's centre (⅝° needs three decimals). */
    cellLat: decimal('cell_lat', { precision: 6, scale: 3, mode: 'number' }).notNull(),
    cellLon: decimal('cell_lon', { precision: 6, scale: 3, mode: 'number' }).notNull(),
    /** MM-DD, 02-29 included. */
    monthDay: char('month_day', { length: 5 }).notNull(),
    stats: json('stats').notNull()
  },
  (table) => [primaryKey({ columns: [table.source, table.cellLat, table.cellLon, table.monthDay] })]
)

/**
 * The climate archive: one row per ERA5 cell (0.25°) and full year, from
 * 1940. `stats` is a ClimateYear from @weatherhub/shared. Filled by
 * dist/climate-fill.js for the cities of the map; a past year never changes.
 */
export const climateYears = mysqlTable(
  'climate_years',
  {
    /** The cell's centre. */
    cellLat: decimal('cell_lat', { precision: 6, scale: 3, mode: 'number' }).notNull(),
    cellLon: decimal('cell_lon', { precision: 6, scale: 3, mode: 'number' }).notNull(),
    year: smallint('year').notNull(),
    stats: json('stats').notNull()
  },
  (table) => [primaryKey({ columns: [table.cellLat, table.cellLon, table.year] })]
)

/**
 * What the IMGW river gauges showed, about once an hour, for the last three
 * days: IMGW gives only the latest measurement, and we compare it with the
 * one of a day before. The time comes first in the key, as reads and
 * deletes go by it.
 */
export const gaugeReadings = mysqlTable(
  'gauge_readings',
  {
    measuredAt: datetime('measured_at', { mode: 'date' }).notNull(),
    /** IMGW's id of the gauge: "150210120". */
    gaugeId: varchar('gauge_id', { length: 12 }).notNull(),
    /** On the gauge's own scale, so it can be below zero. */
    level: smallint('level_cm').notNull()
  },
  (table) => [primaryKey({ columns: [table.measuredAt, table.gaugeId] })]
)
