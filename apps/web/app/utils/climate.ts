import type { ClimateDay, ClimateNormal, ClimateResponse } from '@weatherhub/shared'
import { CLIMATE_PAST_DAYS } from '@weatherhub/shared'
import { placeNow } from './local-time'

/**
 * How a day compares with the 1991–2020 normal for its date: past the 10th or
 * 90th percentile ("warmer than in 9 years out of 10"), within 1.5 °C of the
 * mean ("normal"), or just warmer or cooler than usual.
 */
export type ClimateVerdict = 'muchWarmer' | 'warmer' | 'normal' | 'cooler' | 'muchCooler'

/** The temperature a chart or a verdict reads: the day's maximum or minimum. */
export type ClimateVariable = 'max' | 'min'

/** A difference from the mean smaller than this is "normal" (°C). */
export const NORMAL_MARGIN = 1.5

interface Spread {
  mean: number
  p10: number
  p90: number
}

export function verdictOf(value: number, { mean, p10, p90 }: Spread): ClimateVerdict {
  if (value > p90) return 'muchWarmer'
  if (value < p10) return 'muchCooler'
  if (Math.abs(value - mean) < NORMAL_MARGIN) return 'normal'
  return value > mean ? 'warmer' : 'cooler'
}

/** Warm verdicts are drawn in the warm colour, cool ones in the accent, "normal" muted. */
export function verdictTone(verdict: ClimateVerdict): 'warm' | 'cool' | 'neutral' {
  if (verdict === 'muchWarmer' || verdict === 'warmer') return 'warm'
  if (verdict === 'muchCooler' || verdict === 'cooler') return 'cool'
  return 'neutral'
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** The values of a day the components read: each a number, or null when unknown. */
const ACTUAL_KEYS = [
  'temperatureMax',
  'temperatureMin',
  'temperatureMean',
  'precipitation',
  'snowfall'
] as const
const isDayActual = (actual: unknown) =>
  isObject(actual) &&
  ACTUAL_KEYS.every((key) => actual[key] === null || typeof actual[key] === 'number')

/**
 * Whether an answer has the shape the climate components read (the API's
 * schema is in @weatherhub/shared; zod stays out of the page bundle).
 */
export function isClimate(body: unknown): body is ClimateResponse {
  if (!isObject(body) || !isObject(body.location) || !isObject(body.meta)) return false
  if (!isObject(body.normals) || typeof body.normals.status !== 'string') return false
  return (
    Array.isArray(body.days) &&
    body.days.length > CLIMATE_PAST_DAYS &&
    body.days.every(
      (day) =>
        isObject(day) &&
        typeof day.date === 'string' &&
        isDayActual(day.actual) &&
        (day.normal === null || isObject(day.normal))
    )
  )
}

/** The temperature of a day for one variable, and its normal; null where either is missing. */
export function reading(day: ClimateDay, variable: ClimateVariable) {
  const value = variable === 'max' ? day.actual.temperatureMax : day.actual.temperatureMin
  const normal = variable === 'max' ? day.normal?.temperatureMax : day.normal?.temperatureMin
  if (value === null || !normal) return null
  return { value, normal, verdict: verdictOf(value, normal) }
}

/** Today at the place (the API sends 30 days before it), then the 7 days after. */
export const todayOf = (climate: ClimateResponse) => climate.days[CLIMATE_PAST_DAYS] ?? null
export const weekOf = (climate: ClimateResponse) => climate.days.slice(CLIMATE_PAST_DAYS)
export const pastOf = (climate: ClimateResponse) => climate.days.slice(0, CLIMATE_PAST_DAYS)

/**
 * An answer kept since an earlier day, with its first days let go, so that
 * today is where the API puts it; fewer days follow. Null without today, or
 * without the 30 days before it (by a clock behind the server's).
 */
export function fromToday(climate: ClimateResponse): ClimateResponse | null {
  const today = placeNow(climate.location.utcOffsetSeconds).slice(0, 10)
  const at = climate.days.findIndex(({ date }) => date === today)
  if (at < CLIMATE_PAST_DAYS) return null
  return { ...climate, days: climate.days.slice(at - CLIMATE_PAST_DAYS) }
}

/**
 * A scale for drawing values in °C: whole multiples of 5 around them, with a
 * little room at both ends.
 */
export function scaleFor(values: readonly number[]): { lo: number; hi: number } {
  const finite = values.filter(Number.isFinite)
  if (finite.length === 0) return { lo: -10, hi: 10 }
  const lo = Math.floor(Math.min(...finite) / 5) * 5
  const hi = Math.ceil(Math.max(...finite) / 5) * 5
  return hi - lo < 10 ? { lo: lo - 5, hi: hi + 5 } : { lo, hi }
}

/** Where a value falls on a scale, 0–100 (clamped). */
export function position(value: number, { lo, hi }: { lo: number; hi: number }): number {
  return Math.min(100, Math.max(0, ((value - lo) / (hi - lo)) * 100))
}

/** The day's mean temperature against its normal mean; null without both. */
export function anomaly(day: ClimateDay): number | null {
  const value = day.actual.temperatureMean
  const normal = day.normal?.temperatureMean.mean
  return value === null || normal === undefined ? null : value - normal
}

export interface PastTotals {
  /** Days with every value needed; the sums cover these only. */
  days: number
  meanAnomaly: number | null
  warmerDays: number
  coolerDays: number
  precipitation: number
  precipitationNormal: number
  /** Days with 1 mm or more, and the share of such days the normal gives. */
  wetDays: number
  wetDaysNormal: number
  snowfall: number
  snowfallNormal: number
  /** Snow fell, or usually does (more than 1 cm in the period). */
  showSnow: boolean
  coldest: { date: string; value: number } | null
}

/** Sums over the past days (the 30 before today). */
export function pastTotals(days: readonly ClimateDay[]): PastTotals {
  let n = 0
  let anomalySum = 0
  let warmerDays = 0
  let coolerDays = 0
  let precipitation = 0
  let precipitationNormal = 0
  let wetDays = 0
  let wetDaysNormal = 0
  let snowfall = 0
  let snowfallNormal = 0
  let coldest: PastTotals['coldest'] = null
  for (const day of days) {
    const normal: ClimateNormal | null = day.normal
    const a = anomaly(day)
    const { precipitation: rain, snowfall: snow, temperatureMin } = day.actual
    if (temperatureMin !== null && (!coldest || temperatureMin < coldest.value)) {
      coldest = { date: day.date, value: temperatureMin }
    }
    if (!normal || a === null || rain === null || snow === null) continue
    n++
    anomalySum += a
    if (a > 0) warmerDays++
    else if (a < 0) coolerDays++
    precipitation += rain
    precipitationNormal += normal.precipitation.mean
    if (rain >= 1) wetDays++
    wetDaysNormal += normal.precipitation.wetShare
    snowfall += snow
    snowfallNormal += normal.snowfall.mean
  }
  return {
    days: n,
    meanAnomaly: n ? anomalySum / n : null,
    warmerDays,
    coolerDays,
    precipitation,
    precipitationNormal,
    wetDays,
    wetDaysNormal,
    snowfall,
    snowfallNormal,
    showSnow: snowfall > 0 || snowfallNormal > 1,
    coldest
  }
}

/** The first day of the week (today on) past the 90th or below the 10th percentile of its maximum. */
export function standoutDay(week: readonly ClimateDay[]) {
  for (const day of week) {
    const r = reading(day, 'max')
    if (r && (r.verdict === 'muchWarmer' || r.verdict === 'muchCooler')) return { day, ...r }
  }
  return null
}
