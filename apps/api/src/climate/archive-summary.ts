import {
  ARCHIVE_FROM,
  type ArchiveExtreme,
  type ArchiveRecords,
  CHANGE_RECENT_YEARS,
  CHANGE_REFERENCE,
  type ClimateTrend,
  type ClimateYear
} from '@weatherhub/shared'
import { average, round } from './normals.js'

/**
 * The span of a whole archive: every year from ARCHIVE_FROM to `last`, or to
 * the year before it, so that no city is gone in January until the night adds
 * the new year. Null while years are missing. `years` come in order.
 */
export function wholeSpan(
  years: readonly number[],
  last: number
): { from: number; to: number } | null {
  const to = years.at(-1)
  if (to === undefined || to < last - 1) return null
  return years.length === to - ARCHIVE_FROM + 1 ? { from: ARCHIVE_FROM, to } : null
}

/** More than is shown: rounding a rounded value again would move it by one in the last place. */
const TREND_DIGITS = 4

/** The change over a whole archive (wholeSpan). */
export function archiveTrend(years: readonly ClimateYear[]): ClimateTrend {
  const to = years.at(-1)!.year
  const meanOf = (from: number, to: number) => ({
    from,
    to,
    mean: round(
      average(years.filter(({ year }) => year >= from && year <= to).map(({ mean }) => mean)),
      TREND_DIGITS
    )
  })
  return {
    perDecade: round(slope(years) * 10, TREND_DIGITS),
    reference: meanOf(CHANGE_REFERENCE.from, CHANGE_REFERENCE.to),
    recent: meanOf(to - CHANGE_RECENT_YEARS + 1, to)
  }
}

/** The slope of the least-squares line through the yearly means, °C a year. */
function slope(years: readonly ClimateYear[]): number {
  const middle = average(years.map(({ year }) => year))
  const mean = average(years.map((year) => year.mean))
  let products = 0
  let squares = 0
  for (const year of years) {
    products += (year.year - middle) * (year.mean - mean)
    squares += (year.year - middle) ** 2
  }
  return products / squares
}

/** The records of the years, which come in order; the earliest on a tie. */
export function archiveRecords(years: readonly ClimateYear[]): ArchiveRecords {
  const best = (key: 'warmest' | 'coldest' | 'wettest', beats: Beats): ArchiveExtreme =>
    years.map((year) => year[key]).reduce((a, b) => (beats(b.value, a.value) ? b : a))
  const yearOf = (beats: Beats) => {
    const { year, mean } = years.reduce((a, b) => (beats(b.mean, a.mean) ? b : a))
    return { year, mean }
  }
  return {
    warmest: best('warmest', higher),
    coldest: best('coldest', lower),
    wettest: best('wettest', higher),
    warmestYear: yearOf(higher),
    coldestYear: yearOf(lower)
  }
}

type Beats = (a: number, b: number) => boolean
const higher: Beats = (a, b) => a > b
const lower: Beats = (a, b) => a < b
