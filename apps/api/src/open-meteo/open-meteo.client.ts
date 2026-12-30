import { Logger } from '@nestjs/common'
import type {
  AirHour,
  ForecastCurrent,
  ForecastDay,
  ForecastHour,
  ForecastLocation,
  Language,
  Place
} from '@weatherhub/shared'
import { BUDGET_LIMITS, type WindowKind, blockedUntilFrom429 } from '../budget/budget-windows.js'
import { BudgetExhaustedError, type BudgetService } from '../budget/budget.service.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { SourceError } from '../http/source-error.js'
import type { MetricsService } from '../observability/metrics.service.js'
import type { DailyValues } from '../climate/normals.js'
import { CallSlots, NoSlotError } from './call-slots.js'
import {
  CLIMATE_DAILY_FIELDS,
  mapAir,
  mapClimateDaily,
  mapCurrent,
  mapForecast,
  mapPlace,
  mapPlaces,
  SOURCE_HOURS
} from './mappers.js'

/**
 * Open-Meteo failed. A 429 is not among these: it is a BudgetExhaustedError,
 * as it stops the calls that follow.
 */
export class UpstreamError extends SourceError {
  constructor(
    kind: SourceError['kind'],
    /** The HTTP status, when the source answered. */
    status?: number,
    options?: { cause?: unknown }
  ) {
    super('Open-Meteo', kind, status, options)
    this.name = 'UpstreamError'
  }
}

/** The source knows no place with the id asked for (a 400 "Location ID not found"). */
export class PlaceNotFoundError extends Error {
  constructor(message = 'No place with this id') {
    super(message)
    this.name = 'PlaceNotFoundError'
  }
}

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const GET_URL = 'https://geocoding-api.open-meteo.com/v1/get'
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality'
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive'
/** The whole call, body included. One try: a retry costs budget too. */
export const UPSTREAM_TIMEOUT_MS = 5000

/**
 * Calls sent to one server of the source at a time. The free API answers one
 * request at a time per address and lets four more wait; the next one gets a
 * 429 "Too many concurrent requests". Two places stay free, since other
 * accounts on the host call from the same address. Counted per server, since
 * each keeps the count in its own memory, and forecast, archive and geocoding
 * are three machines (by their addresses on 2026-12-23).
 * https://github.com/open-meteo/open-meteo/blob/main/docs/api-rate-limiting.md
 */
export const MAX_CONCURRENT_CALLS = 3
/**
 * How long a call may wait for its turn. With UPSTREAM_TIMEOUT_MS that is 8 s
 * at most, plus the budget check in the database: the front end gives up on us
 * after 10.
 */
export const MAX_WAIT_MS = 3000

/** An archive call of years of days: about 1 s measured for 5 years; bounded all the same. */
export const ARCHIVE_TIMEOUT_MS = 20_000

/** Cost counted before a call; the real one comes in X-RateLimit-Cost. */
export const ESTIMATED_COST = {
  current: 1,
  forecast: 2.1,
  search: 1,
  place: 1,
  recent: 2,
  air: 1
} as const

/**
 * The climate normals' share of the budget: an archive call is refused when
 * a window's total would pass it, so the rest stays for forecasts: half of
 * each minute, 1000 of each hour and of each day (BUDGET_LIMITS).
 */
export const CLIMATE_CEILINGS = { minute: 150, hour: 1500, day: 4000 } as const satisfies Partial<
  Record<WindowKind, number>
>

/** Days before today in the recent series, and days from today on (today included). */
export const RECENT_PAST_DAYS = 30
export const RECENT_FORECAST_DAYS = 8

/**
 * Open-Meteo's weight of a daily call: days / 14 × variables / 10, at least
 * 1, rounded up to 0.01 (measured 2026-12-20: 91 days of 5 variables cost
 * 3.25, 1833 days 65.46).
 */
export function dailyCallCost(days: number, variables: number): number {
  return Math.max(1, Math.ceil((days / 14) * (variables / 10) * 100) / 100)
}

// Ten variables at most in `current`: Open-Meteo charges one more call for each
// ten. The forecast has 18 for 16 days, which costs 2.06.
const CURRENT_FIELDS =
  'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
const HOURLY_FIELDS =
  'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,apparent_temperature,relative_humidity_2m,wind_gusts_10m'
const DAILY_FIELDS =
  'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max'

const AIR_FIELDS = 'european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone'
/** Hours of air quality in one call, from the current one on: as cheap as 48. */
export const AIR_HOURS = 72

/** A plain decimal, as Open-Meteo writes it ("1.0", "1.7142857"). */
const COST_PATTERN = /^\d{1,9}(\.\d{1,12})?$/

/**
 * Calls Open-Meteo, counting every call against the BudgetService. At most
 * MAX_CONCURRENT_CALLS run at a time per server, the others wait their turn.
 * Each call: `reserve` the estimate, fetch with a 5 s limit, then `record` the
 * cost from X-RateLimit-Cost (the estimate without a usable header, and also
 * after a time limit or network error, since the source may have counted the
 * call).
 * A 429 blocks further calls until the window it names ends.
 *
 * When the database fails to record a cost or a block after a call went out,
 * the call's data still returns, but the client keeps what it owes in memory
 * and pays it before the next call; until that succeeds no call goes out.
 * A database that reads but does not write must not open the way to the
 * source without counting. A `timeout` from the database is ambiguous (the
 * write can still commit late), so paying it again may count one call twice:
 * that errs towards calling the source less, never more. The debt lives in
 * memory only: a restart loses it, like any in-flight request.
 */
export class OpenMeteoClient {
  private readonly logger = new Logger(OpenMeteoClient.name)
  /** Cost of calls made but not yet recorded. */
  private unrecordedCost = 0
  /** A block from a 429 that is not yet stored. */
  private unstoredBlock: Date | undefined
  /** The attempt to pay both, while one runs. */
  private settling: Promise<void> | undefined
  /** The calls running and waiting, per host. */
  private readonly slots = new Map<string, CallSlots>()

  constructor(
    private readonly budget: BudgetService,
    private readonly metrics: MetricsService,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /** Current conditions at a grid point. */
  async current(
    lat: number,
    lon: number
  ): Promise<{ location: ForecastLocation; current: ForecastCurrent }> {
    const url = forecastUrl(lat, lon, { current: CURRENT_FIELDS, forecast_days: '1' })
    return this.call(url, ESTIMATED_COST.current, (raw) => mapCurrent(raw, lat, lon))
  }

  /** The next 48 hours and 16 days at a grid point. */
  async forecast(
    lat: number,
    lon: number
  ): Promise<{ location: ForecastLocation; hourly: ForecastHour[]; daily: ForecastDay[] }> {
    const url = forecastUrl(lat, lon, {
      hourly: HOURLY_FIELDS,
      forecast_hours: String(SOURCE_HOURS),
      daily: DAILY_FIELDS,
      forecast_days: '16'
    })
    return this.call(url, ESTIMATED_COST.forecast, (raw) => mapForecast(raw, lat, lon))
  }

  /** The CAMS air quality model at a grid point: AIR_HOURS hours from this one on. */
  async airQuality(lat: number, lon: number): Promise<AirHour[]> {
    const url = new URL(AIR_URL)
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      hourly: AIR_FIELDS,
      forecast_hours: String(AIR_HOURS),
      timezone: 'GMT'
    }).toString()
    return this.call(url, ESTIMATED_COST.air, (raw) => mapAir(raw, AIR_HOURS))
  }

  /** Up to 10 places whose name matches `q`, named in `lang`. */
  async searchPlaces(q: string, lang: Language): Promise<Place[]> {
    const url = new URL(SEARCH_URL)
    url.search = new URLSearchParams({
      name: q,
      count: '10',
      language: lang,
      format: 'json'
    }).toString()
    return this.call(url, ESTIMATED_COST.search, mapPlaces)
  }

  /** The place with GeoNames id `id`, named in `lang`. Throws PlaceNotFoundError for an unknown id. */
  async getPlace(id: number, lang: Language): Promise<Place> {
    const url = new URL(GET_URL)
    url.search = new URLSearchParams({ id: String(id), language: lang }).toString()
    const mapOwnPlace = (raw: unknown): Place => {
      const place = mapPlace(raw)
      // Never cache another place under this id; inside the map, so it counts as an upstream error.
      if (place.id !== id) throw new Error(`Asked for place ${id}, got ${place.id}`)
      return place
    }
    return this.call(url, ESTIMATED_COST.place, mapOwnPlace, { notFoundOn400: true })
  }

  /**
   * Daily `fields` of the ERA5 reanalysis (0.25°) for the cell
   * centred on `lat`, `lon`, from `start` to `end` (YYYY-MM-DD, both
   * included). Counts against CLIMATE_CEILINGS. Throws an UpstreamError
   * (`bad_response`) when the days returned are not the days asked for.
   */
  async archiveDaily(
    lat: number,
    lon: number,
    start: string,
    end: string,
    fields = CLIMATE_DAILY_FIELDS
  ): Promise<DailyValues[]> {
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1
    const url = new URL(ARCHIVE_URL)
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      start_date: start,
      end_date: end,
      daily: fields,
      models: 'era5',
      timezone: 'auto'
    }).toString()
    return this.call(
      url,
      dailyCallCost(days, fields.split(',').length),
      (raw) => {
        const series = mapClimateDaily(raw, lat, lon, days, fields).days
        if (series[0]?.date !== start || series.at(-1)?.date !== end)
          throw new Error(
            `Asked for ${start}…${end}, got ${series[0]?.date}…${series.at(-1)?.date}`
          )
        return series
      },
      { timeoutMs: ARCHIVE_TIMEOUT_MS, ceilings: CLIMATE_CEILINGS }
    )
  }

  /**
   * The last RECENT_PAST_DAYS days and RECENT_FORECAST_DAYS from today at a
   * forecast grid point: CLIMATE_DAILY_FIELDS, local days of the place.
   */
  async recentDaily(
    lat: number,
    lon: number
  ): Promise<{ location: ForecastLocation; days: DailyValues[] }> {
    const url = forecastUrl(lat, lon, {
      daily: CLIMATE_DAILY_FIELDS,
      past_days: String(RECENT_PAST_DAYS),
      forecast_days: String(RECENT_FORECAST_DAYS)
    })
    return this.call(url, ESTIMATED_COST.recent, (raw) =>
      mapClimateDaily(raw, lat, lon, RECENT_PAST_DAYS + RECENT_FORECAST_DAYS)
    )
  }

  /**
   * One call in its turn: see `callNow`. Throws an UpstreamError
   * (`unavailable`) when its turn does not come in MAX_WAIT_MS; such a call
   * is not sent and costs nothing.
   */
  private async call<T>(
    url: URL,
    estimate: number,
    map: (raw: unknown) => T,
    options: SendOptions = {}
  ): Promise<T> {
    let slots = this.slots.get(url.host)
    if (!slots) {
      slots = new CallSlots(MAX_CONCURRENT_CALLS, MAX_WAIT_MS)
      this.slots.set(url.host, slots)
    }
    try {
      return await slots.run(() => this.callNow(url, estimate, map, options))
    } catch (err) {
      if (!(err instanceof NoSlotError)) throw err
      this.logger.warn(`No turn for a call to ${url.host} in ${MAX_WAIT_MS / 1000} s: not sent`)
      throw new UpstreamError('unavailable', undefined, { cause: err })
    }
  }

  /**
   * One counted call: the JSON body of a 2xx response, mapped by `map`. Every
   * call sent counts in the metrics, as an error unless it gave mapped data
   * or a clear "not found". The debts and the budget are checked in its turn,
   * so a call that waited sees the block a call before it got.
   */
  private async callNow<T>(
    url: URL,
    estimate: number,
    map: (raw: unknown) => T,
    options: SendOptions
  ): Promise<T> {
    await this.settleDebts()
    try {
      await this.budget.reserve(estimate, this.clock(), options.ceilings)
    } catch (err) {
      // A call under ceilings (the climate queue) waits for its share by design: not a rejection.
      if (err instanceof BudgetExhaustedError && !options.ceilings)
        this.metrics.recordBudgetRejection()
      throw err
    }
    let ok = false
    try {
      const result = parse(await this.send(url, estimate, options), map)
      ok = true
      return result
    } catch (err) {
      if (err instanceof PlaceNotFoundError) ok = true
      throw err
    } finally {
      this.metrics.recordUpstream(ok)
    }
  }

  /** Sends a call the budget allowed. Returns the parsed JSON body of a 2xx response. */
  private async send(url: URL, estimate: number, options: SendOptions): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? UPSTREAM_TIMEOUT_MS)
    let response: Response
    try {
      response = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { accept: 'application/json' }
      })
    } catch (err) {
      clearTimeout(timer)
      await this.recordCost(estimate)
      throw new UpstreamError('unavailable', undefined, { cause: err })
    }

    try {
      // Inside the 5 s window: a slow database can make the call time out, but
      // the whole call stays bounded, which CachedFetcher relies on.
      await this.recordCost(costFrom(response.headers.get('x-ratelimit-cost'), estimate))

      if (response.status === 429) {
        const reason = await readReason(response)
        const retryAfter = response.headers.get('retry-after')
        const until = blockedUntilFrom429(retryAfter, reason, this.clock())
        // What the source said, so a block can be told apart later: our own
        // budget running out, a limit shared with other sites on the host's
        // address, or something else. The query (coordinates) stays out.
        this.logger.warn(
          `Open-Meteo answered 429 for ${url.host}${url.pathname}: ` +
            `reason ${quote(reason)}, Retry-After ${quote(retryAfter)}; ` +
            `no calls until ${until.toISOString()}`
        )
        await this.storeBlock(until)
        throw new BudgetExhaustedError(until)
      }
      if (response.status === 400 && options.notFoundOn400) {
        // Only the source's own words make it "not found": any other 400
        // means the request or the API changed.
        const reason = await readReason(response)
        if (reason && /location id not found/i.test(reason)) throw new PlaceNotFoundError()
        // The time limit can cut the body off; that is the source being slow.
        throw new UpstreamError(
          controller.signal.aborted ? 'unavailable' : 'bad_response',
          response.status
        )
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw new UpstreamError(
          response.status >= 500 ? 'unavailable' : 'bad_response',
          response.status
        )
      }
      try {
        return await response.json()
      } catch (err) {
        // The time limit can cut the body off; that is the source being slow.
        throw new UpstreamError(
          controller.signal.aborted ? 'unavailable' : 'bad_response',
          controller.signal.aborted ? undefined : response.status,
          { cause: err }
        )
      }
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Stores what earlier calls left unrecorded. Throws StorageUnavailableError
   * (and keeps the debt) while the database cannot take it. Parallel calls
   * wait for the same attempt, and loop while calls still in flight add to
   * the debt, so none goes out while a debt is unpaid.
   */
  private async settleDebts(): Promise<void> {
    while (this.unrecordedCost > 0 || this.unstoredBlock) {
      this.settling ??= this.payDebts().finally(() => {
        this.settling = undefined
      })
      await this.settling
    }
  }

  private async payDebts(): Promise<void> {
    try {
      const cost = this.unrecordedCost
      if (cost > 0) {
        await this.budget.record(cost, this.clock())
        // Calls that failed to record meanwhile added to the debt: keep their part.
        this.unrecordedCost = Math.max(
          0,
          Math.round((this.unrecordedCost - cost) * 10_000) / 10_000
        )
      }
      const until = this.unstoredBlock
      if (until) {
        if (until > this.clock()) await this.budget.block(until)
        if (this.unstoredBlock === until) this.unstoredBlock = undefined
      }
    } catch (err) {
      throw asStorageError(err)
    }
  }

  /** Records a call's cost; when the database fails, keeps it as a debt. */
  private async recordCost(cost: number): Promise<void> {
    try {
      await this.budget.record(cost, this.clock())
    } catch (err) {
      // Each failed write adds one call; no new call goes out until the debt is paid.
      this.unrecordedCost = Math.min(this.unrecordedCost + cost, BUDGET_LIMITS.month)
      this.logger.warn(`Could not record an Open-Meteo call cost: ${storageCode(err)}`)
    }
  }

  /** Stores a block from a 429; when the database fails, keeps it in memory. */
  private async storeBlock(until: Date): Promise<void> {
    try {
      await this.budget.block(until)
    } catch (err) {
      if (!this.unstoredBlock || until > this.unstoredBlock) this.unstoredBlock = until
      this.logger.warn(`Could not store an Open-Meteo block: ${storageCode(err)}`)
    }
  }
}

interface SendOptions {
  /** A 400 whose reason says "not found" is a PlaceNotFoundError (the lookup by id). */
  notFoundOn400?: boolean
  /** Instead of UPSTREAM_TIMEOUT_MS. */
  timeoutMs?: number
  /** Lower thresholds for this call's reservation (BudgetService.reserve). */
  ceilings?: Partial<Record<WindowKind, number>>
}

function forecastUrl(lat: number, lon: number, params: Record<string, string>): URL {
  const url = new URL(FORECAST_URL)
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: 'auto',
    ...params
  }).toString()
  return url
}

/** Maps a body; a body that does not match is a bad response from the source. */
function parse<T>(raw: unknown, map: (raw: unknown) => T): T {
  try {
    return map(raw)
  } catch (err) {
    throw new UpstreamError('bad_response', undefined, { cause: err })
  }
}

/** X-RateLimit-Cost when it is a plain number from 0 to the monthly threshold, else the estimate. */
function costFrom(header: string | null, estimate: number): number {
  const text = header?.trim()
  if (!text || !COST_PATTERN.test(text)) return estimate
  const cost = Number(text)
  return cost <= BUDGET_LIMITS.month ? cost : estimate
}

/**
 * A value from the source for a log line: one line of printable ASCII, at most
 * 200 characters before escaping. Anything else (control, bidi) is written as
 * \uXXXX, so a log viewer shows it instead of acting on it.
 */
function quote(value: string | null): string {
  if (value === null) return 'none'
  const text = JSON.stringify(value.replace(/\s+/g, ' ').slice(0, 200))
  return text.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

/** The `reason` of an error body (`{"error":true,"reason":"Hourly API request limit exceeded…"}`). */
async function readReason(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object' && 'reason' in body && typeof body.reason === 'string')
      return body.reason
  } catch {
    // No JSON body: the block falls back to Retry-After or one hour.
  }
  return null
}

function asStorageError(err: unknown): StorageUnavailableError {
  return err instanceof StorageUnavailableError ? err : new StorageUnavailableError(err)
}

function storageCode(err: unknown): string {
  return err instanceof StorageUnavailableError ? err.code : 'unknown'
}
