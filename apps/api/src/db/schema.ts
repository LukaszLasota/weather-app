// Read by drizzle-kit as well as by the API: no relative imports here, because
// drizzle-kit loads this file without NodeNext's `.js` resolution.
import {
  boolean,
  char,
  customType,
  datetime,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  tinyint,
  uniqueIndex,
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

/**
 * Text compared character by character. The database's own collation takes
 * "josé@example.com" and "jose@example.com" for one address, which would let
 * one person into the other's account; a token must match exactly as well.
 */
const exactText = customType<{ data: string; config: { length: number } }>({
  dataType: (config) => `varchar(${config!.length}) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`
})

const ACCOUNT_ID_LENGTH = 36
const time = (name: string) => datetime(name, { mode: 'date', fsp: 3 }).notNull()

/**
 * People with an account. The four tables below belong to Better Auth, which
 * finds the columns by their property names; the columns it also knows but we
 * do not want (client address, user agent, tokens of Google and GitHub) are left
 * out, so they cannot be stored even by mistake (see src/auth/auth.ts).
 */
export const users = mysqlTable(
  'users',
  {
    id: exactText('id', { length: ACCOUNT_ID_LENGTH }).primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    /** Lower case: Better Auth lowers it before every write and lookup. */
    email: exactText('email', { length: 255 }).notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: varchar('image', { length: 255 }),
    createdAt: time('created_at'),
    updatedAt: time('updated_at')
  },
  (table) => [uniqueIndex('users_email_idx').on(table.email)]
)

const userId = () =>
  exactText('user_id', { length: ACCOUNT_ID_LENGTH })
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })

/** Who is signed in; the cookie holds the token with a signature. */
export const sessions = mysqlTable(
  'sessions',
  {
    id: exactText('id', { length: ACCOUNT_ID_LENGTH }).primaryKey(),
    userId: userId(),
    token: exactText('token', { length: 64 }).notNull(),
    expiresAt: time('expires_at'),
    /** Browser and system or device, like "Chrome, Windows"; null when not known, and before release 2.6.0. */
    device: varchar('device', { length: 40 }),
    createdAt: time('created_at'),
    /** Renewed once a day at most, while the session is in use. */
    updatedAt: time('updated_at')
  },
  (table) => [
    uniqueIndex('sessions_token_idx').on(table.token),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt)
  ]
)

/** How a person signs in: `google`, `github` or `credential` (a password). */
export const authAccounts = mysqlTable(
  'auth_accounts',
  {
    id: exactText('id', { length: ACCOUNT_ID_LENGTH }).primaryKey(),
    userId: userId(),
    providerId: exactText('provider_id', { length: 32 }).notNull(),
    /** The person's id at the provider; for a password, our own user id. */
    accountId: exactText('account_id', { length: 255 }).notNull(),
    /** scrypt, with its salt; null for Google and GitHub. */
    password: varchar('password', { length: 255 }),
    createdAt: time('created_at'),
    updatedAt: time('updated_at')
  },
  (table) => [
    uniqueIndex('auth_accounts_provider_idx').on(table.providerId, table.accountId),
    index('auth_accounts_user_id_idx').on(table.userId)
  ]
)

/** One-time values with a time limit, such as a password reset. */
export const authVerifications = mysqlTable(
  'auth_verifications',
  {
    id: exactText('id', { length: ACCOUNT_ID_LENGTH }).primaryKey(),
    identifier: exactText('identifier', { length: 255 }).notNull(),
    value: text('value').notNull(),
    expiresAt: time('expires_at'),
    createdAt: time('created_at'),
    updatedAt: time('updated_at')
  },
  (table) => [
    index('auth_verifications_identifier_idx').on(table.identifier),
    index('auth_verifications_expires_at_idx').on(table.expiresAt)
  ]
)

/**
 * Mail sent in the last 24 hours, for its limits. No address: an HMAC of it,
 * so the row says nothing to someone who has only the database.
 */
export const accountMails = mysqlTable(
  'account_mails',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    addressHash: char('address_hash', { length: 64 }).notNull(),
    purpose: mysqlEnum('purpose', ['account', 'reset']).notNull(),
    reservedAt: time('reserved_at')
  },
  (table) => [
    index('account_mails_address_hash_idx').on(table.addressHash),
    index('account_mails_reserved_at_idx').on(table.reservedAt)
  ]
)

/** What an account keeps for its devices, one row for each from the first save on. */
export const accountData = mysqlTable('account_data', {
  userId: userId().primaryKey(),
  /** One more with every save: a device that knows an older one must join the two first. */
  version: int('version', { unsigned: true }).notNull(),
  places: json('places').notNull(),
  settings: json('settings'),
  dashboard: json('dashboard'),
  /** What notifications are about (pushSettingsSchema); saved by itself, without a new version. */
  notifications: json('notifications'),
  /** The ids of the last saves, the latest first (see accountDataSchema). */
  saves: json('saves').notNull(),
  updatedAt: time('updated_at')
})

/** Up to 16 MB; mysql2 gives it as a Buffer. */
const bytes = customType<{ data: Buffer }>({ dataType: () => 'mediumblob' })

/** Our own small copy of a person's photo at Google or GitHub, so pages ask neither of them. */
export const userAvatars = mysqlTable('user_avatars', {
  userId: userId().primaryKey(),
  /** Whose photo it is: it goes when this way to sign in goes. */
  providerId: exactText('provider_id', { length: 32 }).notNull(),
  type: varchar('type', { length: 32 }).notNull(),
  content: bytes('content').notNull(),
  updatedAt: time('updated_at')
})

/**
 * The browsers that get notifications: where the push service of each takes
 * them, and its keys. Signing out, in whatever way, takes the row along.
 */
export const pushTargets = mysqlTable(
  'push_targets',
  {
    id: exactText('id', { length: ACCOUNT_ID_LENGTH }).primaryKey(),
    userId: userId(),
    sessionId: exactText('session_id', { length: ACCOUNT_ID_LENGTH })
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    endpoint: exactText('endpoint', { length: 1024 }).notNull(),
    /** sha256 of the endpoint, which is too long for an index. */
    endpointHash: char('endpoint_hash', { length: 64 }).notNull(),
    p256dh: exactText('p256dh', { length: 87 }).notNull(),
    auth: exactText('auth', { length: 22 }).notNull(),
    lang: mysqlEnum('lang', ['pl', 'en']).notNull(),
    /** The warnings this device has been told of, until they end (see src/push/warning-news.ts). */
    told: json('told'),
    /** The day of the last look at the weather of tomorrow for this device, "2026-12-30". */
    weatherFor: char('weather_for', { length: 10 }),
    createdAt: time('created_at')
  },
  (table) => [
    index('push_targets_user_id_idx').on(table.userId),
    uniqueIndex('push_targets_session_id_idx').on(table.sessionId),
    uniqueIndex('push_targets_endpoint_hash_idx').on(table.endpointHash)
  ]
)
