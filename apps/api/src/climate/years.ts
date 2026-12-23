import { ARCHIVE_FROM, type ArchiveExtreme, type ClimateYear } from '@weatherhub/shared'
import { type DailyValues, IncompleteSeriesError, average, isoDate, round } from './normals.js'

const DAY_MS = 86_400_000
/** A year with more days than this without a value is not summed up: its mean and sum would lie. */
const MAX_MISSING_DAYS = 5
/** ERA5 comes about 5 days late: a year counts as full from 10 January on. */
const ERA5_DELAY_DAYS = 9

/** The last year ERA5 has every day of. */
export function lastFullYear(now: Date): number {
  return new Date(now.getTime() - ERA5_DELAY_DAYS * DAY_MS).getUTCFullYear() - 1
}

/** The years from ARCHIVE_FROM to `last` not in `have`, in runs of `max` years at most. */
export function missingYears(
  have: ReadonlySet<number>,
  last: number,
  max: number
): { from: number; to: number }[] {
  const runs: { from: number; to: number }[] = []
  for (let year = ARCHIVE_FROM; year <= last; year++) {
    if (have.has(year)) continue
    const run = runs.at(-1)
    if (run && run.to === year - 1 && year - run.from < max) run.to = year
    else runs.push({ from: year, to: year })
  }
  return runs
}

/** `year` summed up from a series with its days. Throws an IncompleteSeriesError when too few have values. */
export function summariseYear(year: number, series: readonly DailyValues[]): ClimateYear {
  const days = series.filter((day) => day.date.startsWith(`${year}-`))
  const length = Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS)
  const column = (key: keyof Omit<DailyValues, 'date'>): ArchiveExtreme[] => {
    const values = days.flatMap((day) => {
      const value = day[key]
      return value === null || !Number.isFinite(value) ? [] : [{ value, date: day.date }]
    })
    // Without its last day the year is still coming in: kept now, it would never be complete.
    if (values.length < length - MAX_MISSING_DAYS || values.at(-1)?.date !== `${year}-12-31`)
      throw new IncompleteSeriesError(`${year} has ${values.length} days of ${key}`)
    return values
  }
  const precipitation = column('precipitation')
  const valuesOf = (entries: readonly ArchiveExtreme[]) => entries.map((entry) => entry.value)
  return {
    year,
    mean: round(average(valuesOf(column('temperatureMean'))), 2),
    warmest: extreme(column('temperatureMax'), (a, b) => a > b),
    coldest: extreme(column('temperatureMin'), (a, b) => a < b),
    wettest: extreme(precipitation, (a, b) => a > b),
    precipitation: round(valuesOf(precipitation).reduce((a, b) => a + b, 0))
  }
}

/** The entry that beats every other; the earliest on a tie, as the days come in order. */
function extreme(
  entries: readonly ArchiveExtreme[],
  beats: (a: number, b: number) => boolean
): ArchiveExtreme {
  const best = entries.reduce((held, entry) => (beats(entry.value, held.value) ? entry : held))
  return { value: round(best.value), date: best.date }
}

/** The first and the last day of the years `from` to `to`. */
export function yearsRange(from: number, to: number): { start: string; end: string } {
  return { start: isoDate(Date.UTC(from, 0, 1)), end: isoDate(Date.UTC(to, 11, 31)) }
}
