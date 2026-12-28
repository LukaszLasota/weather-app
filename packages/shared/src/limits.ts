/** Hours in `hourly` and days in `daily` (Open-Meteo `forecast_hours` and `forecast_days`). */
export const FORECAST_HOURS = 48
export const FORECAST_DAYS = 16

/** The reference period of the normals (WMO). */
export const CLIMATE_PERIOD = { from: 1991, to: 2020 } as const

/** Days around a calendar day whose values make its sample (±7: 15 days a year). */
export const CLIMATE_WINDOW_DAYS = 7

/** Days before today and after it that GET /api/climate answers for. */
export const CLIMATE_PAST_DAYS = 30
export const CLIMATE_FUTURE_DAYS = 7

/** The first year of the archive: ERA5 begins on 1 January 1940. */
export const ARCHIVE_FROM = 1940

/** What the last years are compared with: WMO's reference period for the change of the climate. */
export const CHANGE_REFERENCE = { from: 1961, to: 1990 } as const
/** The last years compared with it. */
export const CHANGE_RECENT_YEARS = 10

/** Places on the "my places" list, in the browser and in an account alike. */
export const MAX_SAVED_PLACES = 20

/** Tiles on a dashboard, in the browser and in an account alike. */
export const MAX_TILES = 12

/** Sessions GET /api/account/sessions lists: those used last. */
export const MAX_LISTED_SESSIONS = 50

/** Characters in a password. Long ones need no rules about digits and symbols. */
export const PASSWORD_LENGTH = { min: 10, max: 128 } as const
/** Characters in an e-mail address. */
export const MAX_EMAIL_LENGTH = 254
/**
 * Zod's own pattern, but with no dash in front: mail programs would read that
 * as an option. Written out here for the pages, which check the same without Zod.
 */
export const EMAIL_PATTERN =
  /^(?!-)(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/
/** Characters in the name of a person. */
export const MAX_NAME_LENGTH = 100

/** Points in one GET /api/counties: every saved place at once. */
export const MAX_COUNTY_POINTS = MAX_SAVED_PLACES
