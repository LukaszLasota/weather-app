import { roundToGrid } from '@weatherhub/shared'
import { desc, eq } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { climateNormals, geoPlaces } from '../db/schema.js'
import type { ClimateCell } from './climate-normals.store.js'
import { ClimateClosedError, type ClimatePreparer } from './climate-preparer.js'
import { NORMALS_STEP } from './climate.service.js'

/** Cells a night may prepare: half of the climate's 4000 a day (about 392 each). */
export const NIGHT_CELLS = 5

/**
 * The ERA5 cells of the places in `country` without normals, the cell of
 * the most populous place first (a cell ranks by its largest place).
 */
export async function cellsToFill(
  db: MySql2Database,
  country = 'PL'
): Promise<ClimateCell[] | null> {
  const places = await db
    .select({
      latitude: geoPlaces.latitude,
      longitude: geoPlaces.longitude,
      population: geoPlaces.population
    })
    .from(geoPlaces)
    .where(eq(geoPlaces.countryCode, country))
    .orderBy(desc(geoPlaces.population), geoPlaces.id)
  // Without populations (an import that failed) the order would be random villages.
  if (!places.some((place) => place.population > 0)) return null
  const done = await db
    .selectDistinct({ latitude: climateNormals.cellLat, longitude: climateNormals.cellLon })
    .from(climateNormals)
    .where(eq(climateNormals.source, 'era5'))
  const key = (cell: ClimateCell) => `${cell.latitude}:${cell.longitude}`
  const seen = new Set(done.map(key))
  const cells: ClimateCell[] = []
  for (const place of places) {
    const cell = {
      latitude: roundToGrid(place.latitude, NORMALS_STEP),
      longitude: roundToGrid(place.longitude, NORMALS_STEP)
    }
    if (seen.has(key(cell))) continue
    seen.add(key(cell))
    cells.push(cell)
  }
  return cells
}

export interface FillResult {
  status: 'done' | 'closed' | 'failed'
  prepared: number
  failed: number
  left: number
  /** The error name of the failure that ended a `failed` run. */
  error?: string
}

/** Failed cells in one run past which the source is taken to be down. */
const MAX_FAILURES = 2

/**
 * Prepares up to `maxCells` of `cells` in order, one at a time; stops
 * early when the budget share closes. A failed cell is skipped (the next
 * night tries it again); a second failure ends the run as `failed`.
 */
export async function fill(
  preparer: Pick<ClimatePreparer, 'prepareCell'>,
  cells: readonly ClimateCell[],
  maxCells = NIGHT_CELLS
): Promise<FillResult> {
  let prepared = 0
  let failed = 0
  let done = 0
  const result = (status: FillResult['status'], error?: string): FillResult => ({
    status,
    prepared,
    failed,
    left: cells.length - prepared - done,
    ...(error === undefined ? {} : { error })
  })
  for (const cell of cells) {
    if (prepared >= maxCells) break
    try {
      if (await preparer.prepareCell(cell)) prepared++
      else done++
    } catch (err) {
      if (err instanceof ClimateClosedError) return result('closed')
      if (++failed >= MAX_FAILURES)
        return result('failed', err instanceof Error ? err.name : 'unknown')
    }
  }
  return result('done')
}

/** The one line the command prints. */
export function fillLine(result: FillResult): string {
  const failed = result.failed > 0 ? `, ${result.failed} failed` : ''
  const tail = `${result.prepared} cells${failed}, ${result.left} left`
  if (result.status === 'done') return `climate-fill: prepared ${tail}`
  if (result.status === 'closed') return `climate-fill: stopped (budget) after ${tail}`
  return `climate-fill: failed (${result.error}) after ${tail}`
}
