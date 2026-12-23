import { CLIMATE_PERIOD, CLIMATE_WINDOW_DAYS, type ClimateNormal } from '@weatherhub/shared'

/** One day of the source's daily series. Units: °C, mm, cm (snowfall). */
export interface DailyValues {
  /** YYYY-MM-DD. */
  date: string
  temperatureMax: number | null
  temperatureMin: number | null
  temperatureMean: number | null
  precipitation: number | null
  snowfall: number | null
}

/** The calendar days a normal is computed for: 01-01 … 12-31, 02-29 included (366). */
export const MONTH_DAYS: readonly string[] = Array.from({ length: 366 }, (_, i) =>
  isoDate(Date.UTC(2020, 0, 1 + i)).slice(5)
)

/** Precipitation from which a day counts as wet (WMO), in mm. */
const WET_DAY_MM = 1
/** Less of a sample than this share present means the series is broken, not a dry spell. */
const MIN_PRESENT_SHARE = 0.9

const DAY_MS = 86_400_000

/** The first and last date the normals need: the period with the window on both sides. */
export function seriesRange(): { start: string; end: string } {
  return {
    start: isoDate(Date.UTC(CLIMATE_PERIOD.from, 0, 1) - CLIMATE_WINDOW_DAYS * DAY_MS),
    end: isoDate(Date.UTC(CLIMATE_PERIOD.to, 11, 31) + CLIMATE_WINDOW_DAYS * DAY_MS)
  }
}

/** Thrown when the series lacks days or values the normals need. */
export class IncompleteSeriesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IncompleteSeriesError'
  }
}

/**
 * The normal of each calendar day (MONTH_DAYS) from a daily series covering
 * seriesRange(). For each year of the period, the sample is the day and the
 * CLIMATE_WINDOW_DAYS on each side (15 days, across the turn of the year);
 * 02-29 falls on 02-28 in common years. Means and percentiles come from that
 * sample, records from the calendar day itself (for 02-29, of leap years). Values are rounded to 0.1
 * (the share of wet days to 0.01).
 */
export function computeNormals(series: readonly DailyValues[]): Map<string, ClimateNormal> {
  const byDate = new Map(series.map((day) => [day.date, day]))
  const normals = new Map<string, ClimateNormal>()
  for (const monthDay of MONTH_DAYS) {
    const sample: DailyValues[] = []
    const days: { year: number; values: DailyValues }[] = []
    for (let year = CLIMATE_PERIOD.from; year <= CLIMATE_PERIOD.to; year++) {
      const centre = calendarDay(year, monthDay)
      for (let offset = -CLIMATE_WINDOW_DAYS; offset <= CLIMATE_WINDOW_DAYS; offset++) {
        const date = isoDate(centre + offset * DAY_MS)
        const values = byDate.get(date)
        if (!values) throw new IncompleteSeriesError(`No values for ${date}`)
        sample.push(values)
        // The record of 29 February comes from leap years only.
        if (offset === 0 && (monthDay !== '02-29' || isLeap(year))) days.push({ year, values })
      }
    }
    normals.set(monthDay, normalOf(monthDay, sample, days))
  }
  return normals
}

function normalOf(
  monthDay: string,
  sample: readonly DailyValues[],
  days: readonly { year: number; values: DailyValues }[]
): ClimateNormal {
  const of = (key: keyof Omit<DailyValues, 'date'>) => present(monthDay, key, sample)
  const max = of('temperatureMax')
  const min = of('temperatureMin')
  const mean = of('temperatureMean')
  const rain = of('precipitation')
  const snow = of('snowfall')
  return {
    temperatureMax: { ...spread(max), ...record(days, 'temperatureMax', 'highest') },
    temperatureMin: { ...spread(min), ...record(days, 'temperatureMin', 'lowest') },
    temperatureMean: spread(mean),
    precipitation: {
      mean: round(average(rain)),
      p90: round(percentile(rain, 0.9)),
      wetShare: Math.round((rain.filter((v) => v >= WET_DAY_MM).length / rain.length) * 100) / 100,
      ...record(days, 'precipitation', 'highest')
    },
    snowfall: { mean: round(average(snow)), ...record(days, 'snowfall', 'highest') }
  }
}

/** The non-null values of `key` in the sample, sorted; throws when too many are missing. */
function present(
  monthDay: string,
  key: keyof Omit<DailyValues, 'date'>,
  sample: readonly DailyValues[]
): number[] {
  const values = sample
    .map((day) => day[key])
    .filter((v): v is number => v !== null && Number.isFinite(v))
  if (values.length < sample.length * MIN_PRESENT_SHARE)
    throw new IncompleteSeriesError(`Too few values of ${key} around ${monthDay}`)
  return values.sort((a, b) => a - b)
}

function spread(sorted: readonly number[]): { mean: number; p10: number; p90: number } {
  return {
    mean: round(average(sorted)),
    p10: round(percentile(sorted, 0.1)),
    p90: round(percentile(sorted, 0.9))
  }
}

/** The highest (or lowest) value on the calendar day itself, and its year (the earliest on a tie). */
function record(
  days: readonly { year: number; values: DailyValues }[],
  key: keyof Omit<DailyValues, 'date'>,
  which: 'highest' | 'lowest'
): { record: number; recordYear: number } {
  let best: { record: number; recordYear: number } | undefined
  for (const { year, values } of days) {
    const value = values[key]
    if (value === null || !Number.isFinite(value)) continue
    if (!best || (which === 'highest' ? value > best.record : value < best.record))
      best = { record: value, recordYear: year }
  }
  if (!best) throw new IncompleteSeriesError(`No ${key} on any ${days.length} days`)
  return { record: round(best.record), recordYear: best.recordYear }
}

/** Linear interpolation between the closest ranks (R type 7, as in numpy). `sorted` ascending, not empty. */
export function percentile(sorted: readonly number[], p: number): number {
  const rank = (sorted.length - 1) * p
  const low = Math.floor(rank)
  const high = Math.ceil(rank)
  return sorted[low]! + (sorted[high]! - sorted[low]!) * (rank - low)
}

export const average = (values: readonly number[]) =>
  values.reduce((a, b) => a + b, 0) / values.length

/** To 0.1 (or `digits` decimals), without -0. */
export const round = (value: number, digits = 1) => {
  const r = Math.round(value * 10 ** digits) / 10 ** digits
  return r === 0 ? 0 : r
}

/** The UTC midnight of `monthDay` in `year`; 02-29 in a common year is 02-28. */
function calendarDay(year: number, monthDay: string): number {
  const month = Number(monthDay.slice(0, 2)) - 1
  const day = Number(monthDay.slice(3))
  const time = Date.UTC(year, month, day)
  // Date.UTC rolls 02-29 of a common year over to 03-01.
  return new Date(time).getUTCMonth() === month ? time : Date.UTC(year, month, day - 1)
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function isoDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}
