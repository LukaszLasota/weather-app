import { z } from 'zod'

const count = z.number().int().nonnegative()

/**
 * How requests for one kind of cache entry went since the process started:
 * served fresh (`hit`), stale (`stale`) or loaded from the source (`miss`);
 * not served because our limits said no (`refused`: the call budget, a 429
 * from the source or the block it set, the client's new-places or search quota) or
 * because the source or the database failed (`error`).
 */
export const cacheCountsSchema = z.object({
  hit: count,
  miss: count,
  stale: count,
  refused: count,
  error: count
})
export type CacheCounts = z.infer<typeof cacheCountsSchema>

/** Cost spent in the current window, against our threshold. */
export const budgetWindowSchema = z.object({
  used: z.number().nonnegative(),
  limit: z.number().positive()
})

/** The body of GET /api/status: counters since the process started and the call budget. */
export const statusResponseSchema = z.object({
  version: z.string(),
  /**
   * Whether people can sign in: `off` without the settings for it,
   * `misconfigured` when some are missing or wrong (the log names them).
   */
  accounts: z.enum(['on', 'off', 'misconfigured']),
  /** The same for notifications. */
  notifications: z.enum(['on', 'off', 'misconfigured']),
  uptimeSeconds: count,
  memoryRssMb: z.number().nonnegative(),
  cache: z.object({
    current: cacheCountsSchema,
    forecast: cacheCountsSchema,
    search: cacheCountsSchema,
    /** Place lookups by id (GET /api/places/:id). */
    place: cacheCountsSchema,
    /** The two IMGW lists of GET /api/warnings, each counted. */
    warnings: cacheCountsSchema,
    /** The IMGW gauges of GET /api/rivers and /api/rivers/nearest. */
    rivers: cacheCountsSchema,
    /** The air quality model of GET /api/air. */
    air: cacheCountsSchema,
    /** The GIOŚ stations of GET /api/air and /api/air/stations. */
    airStations: cacheCountsSchema
  }),
  upstream: z.object({
    /** Calls sent to Open-Meteo. */
    calls: count,
    /** Calls that gave no usable data: network error, time limit, non-2xx, bad body. */
    errors: count,
    /** Calls not sent because the budget or a block from a 429 stopped them. */
    budgetRejections: count
  }),
  /** Null when the database does not answer. */
  budget: z
    .object({
      minute: budgetWindowSchema,
      hour: budgetWindowSchema,
      day: budgetWindowSchema,
      month: budgetWindowSchema
    })
    .nullable(),
  /** Until when a 429 from Open-Meteo stops calls; null when no block is on (or unknown). */
  blockedUntil: z.iso.datetime().nullable()
})
export type StatusResponse = z.infer<typeof statusResponseSchema>
