import { type ClimateYear, MAP_CITIES, climateYearSchema } from '@weatherhub/shared'
import { ARCHIVE_YEAR_FIELDS } from '../open-meteo/mappers.js'
import { dailyCallCost } from '../open-meteo/open-meteo.client.js'
import type { ClimateCell } from './climate-normals.store.js'
import { CELL_COST } from './climate-preparer.js'
import type { ClimateYearsStore } from './climate-years.store.js'
import { normalsCell } from './climate.service.js'
import { type DailyValues, IncompleteSeriesError } from './normals.js'
import { ClimateClosedError, type PatientArchive } from './patient-archive.js'
import { missingYears, summariseYear, yearsRange } from './years.js'

/**
 * Calls a night may spend on the archive: three cities of about 900. The
 * rest of the climate's 4000 a day stays for the cells visitors ask for.
 */
export const NIGHT_ARCHIVE_CALLS = 2800

/** Years in one call: about 52 of the 150 a minute that climate may take. */
const YEARS_PER_CALL = 5
/** Cells failed in one run past which the source is taken to be down. */
const MAX_FAILURES = 2
const DAY_MS = 86_400_000

/** The cells the archive is kept for: those of the map's cities. */
export const ARCHIVE_CELLS: readonly ClimateCell[] = [
  ...new Map(
    MAP_CITIES.map(({ latitude, longitude }) => normalsCell(latitude, longitude)).map((cell) => [
      `${cell.latitude}:${cell.longitude}`,
      cell
    ])
  ).values()
]

export interface ArchiveResult {
  status: 'done' | 'closed' | 'failed'
  /** Cells with every year, of `cells`. */
  ready: number
  cells: number
  /** Years added in this run. */
  added: number
  /** Years not kept: too few values, or one that would not parse. */
  incomplete: number
  /** Calls spent, by our estimate. */
  calls: number
  /** Cells left for the next night after an error, and the name of the last one. */
  failed: number
  error?: string
}

/**
 * Adds the missing years up to `lastYear`, cell after cell, a few years a
 * call, each call saved at once: a run that ends early goes on from there
 * the next night. Stops before a call that would pass `maxCalls`, and when
 * the budget share closes. A failed cell is left for the next night; a
 * second one ends the run as `failed`.
 */
export async function fillArchive(
  archive: PatientArchive,
  store: ClimateYearsStore,
  cells: readonly ClimateCell[],
  lastYear: number,
  maxCalls = NIGHT_ARCHIVE_CALLS
): Promise<ArchiveResult> {
  const missing: { cell: ClimateCell; runs: { from: number; to: number }[] }[] = []
  for (const cell of cells) {
    const have = new Set((await archive.retry(() => store.years(cell))).map((year) => year.year))
    const runs = missingYears(have, lastYear, YEARS_PER_CALL)
    if (runs.length > 0) missing.push({ cell, runs })
  }

  let ready = cells.length - missing.length
  let added = 0
  let incomplete = 0
  let calls = 0
  let failed = 0
  let error: string | undefined
  const result = (status: ArchiveResult['status']): ArchiveResult => ({
    status,
    ready,
    cells: cells.length,
    added,
    incomplete,
    calls,
    failed,
    ...(error === undefined ? {} : { error })
  })

  for (const { cell, runs } of missing) {
    const waited = { ms: 0 }
    let whole = true
    try {
      for (const { from, to } of runs) {
        const { start, end } = yearsRange(from, to)
        const cost = callCost(start, end)
        if (calls + cost > maxCalls) return result('done')
        calls += cost
        const days = await archive.days(cell, start, end, waited, ARCHIVE_YEAR_FIELDS)
        const years = summariseYears(from, to, days)
        await archive.retry(() => store.save(cell, years))
        added += years.length
        const lacking = to - from + 1 - years.length
        incomplete += lacking
        if (lacking > 0) whole = false
      }
      if (whole) ready++
    } catch (err) {
      if (err instanceof ClimateClosedError) return result('closed')
      failed++
      error = err instanceof Error ? err.name : 'unknown'
      if (failed >= MAX_FAILURES) return result('failed')
    }
  }
  return result('done')
}

/**
 * The years that have enough values; the others stay missing, as does one that
 * would not parse when read back: a row of the table always counts as its year.
 */
function summariseYears(from: number, to: number, days: readonly DailyValues[]): ClimateYear[] {
  const years: ClimateYear[] = []
  for (let year = from; year <= to; year++) {
    try {
      const { success, data } = climateYearSchema.safeParse(summariseYear(year, days))
      if (success) years.push(data)
    } catch (err) {
      if (!(err instanceof IncompleteSeriesError)) throw err
    }
  }
  return years
}

function callCost(start: string, end: string): number {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1
  return dailyCallCost(days, ARCHIVE_YEAR_FIELDS.split(',').length)
}

/** The archive's part of the command's line. */
export function archiveLine(result: ArchiveResult): string {
  const incomplete = result.incomplete > 0 ? `, ${result.incomplete} incomplete` : ''
  const failed = result.failed > 0 ? `, ${result.failed} failed (${result.error})` : ''
  const stopped = result.status === 'closed' ? ', stopped (budget)' : ''
  return `archive ${result.ready} of ${result.cells} cells, ${result.added} years added${incomplete}${failed}${stopped}`
}

/** How many cells of normals, `maxCells` at most, the night has calls for after the archive. */
export const normalsAfter = (archive: ArchiveResult, maxCells: number): number =>
  archive.status === 'done'
    ? Math.min(maxCells, Math.floor(Math.max(NIGHT_ARCHIVE_CALLS - archive.calls, 0) / CELL_COST))
    : 0
