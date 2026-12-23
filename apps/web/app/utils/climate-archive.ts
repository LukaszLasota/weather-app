import type { ClimateArchive, ClimateYear } from '@weatherhub/shared'

/** The archive of a city once every year is there. */
export type ReadyArchive = Extract<ClimateArchive, { status: 'ready' }>

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const has = (value: unknown, ...keys: string[]) =>
  isObject(value) && keys.every((key) => Number.isFinite(value[key]))
const isExtreme = (value: unknown) =>
  isObject(value) &&
  Number.isFinite(value.value) &&
  // A date that is none would throw while it is formatted.
  /^\d{4}-\d{2}-\d{2}$/.test(String(value.date))

/**
 * Whether an answer has the shape the archive's components read (the API's
 * schema is in @weatherhub/shared; zod stays out of the page bundle).
 */
export function isClimateArchive(body: unknown): body is ClimateArchive {
  if (!isObject(body)) return false
  if (body.status === 'pending') return has(body, 'years', 'of')
  const { years, trend, records } = body
  return (
    body.status === 'ready' &&
    has(body.period, 'from', 'to') &&
    Array.isArray(years) &&
    years.length > 0 &&
    years.every(
      (year) =>
        has(year, 'year', 'mean', 'precipitation') &&
        isExtreme(year.warmest) &&
        isExtreme(year.coldest)
    ) &&
    isObject(trend) &&
    has(trend, 'perDecade') &&
    has(trend.reference, 'from', 'to', 'mean') &&
    has(trend.recent, 'from', 'to', 'mean') &&
    isObject(records) &&
    [records.warmest, records.coldest, records.wettest].every(isExtreme) &&
    [records.warmestYear, records.coldestYear].every((year) => has(year, 'year', 'mean'))
  )
}

/** The trend at each year, °C: a line through the middle of the years. */
export function trendLine(years: readonly ClimateYear[], perDecade: number): number[] {
  const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const middle = average(years.map(({ year }) => year))
  const mean = average(years.map((year) => year.mean))
  return years.map(({ year }) => mean + ((year - middle) * perDecade) / 10)
}

/** Under this (°C) two means are the same, as one decimal place shows. */
const SAME = 0.05

/** The difference of two means (°C), and what the first one is in words. */
export function differenceOf(mean: number, other: number) {
  // As exact as the API's means: 9.42 − 8.07 is 1.3499… otherwise, one decimal place lower.
  const value = Number((mean - other).toFixed(4))
  const kind = Math.abs(value) < SAME ? 'same' : value > 0 ? 'warmer' : 'cooler'
  return { value, kind } as const
}

/** How the last years compare with the reference period. */
export const changeOf = ({ trend }: ReadyArchive) =>
  differenceOf(trend.recent.mean, trend.reference.mean)
