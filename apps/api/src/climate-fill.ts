import { parseArgs } from 'node:util'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { BudgetService } from './budget/budget.service.js'
import {
  ARCHIVE_CELLS,
  NIGHT_ARCHIVE_CALLS,
  archiveLine,
  fillArchive,
  normalsAfter
} from './climate/archive-fill.js'
import { ClimateNormalsStore } from './climate/climate-normals.store.js'
import { ClimatePreparer, ClimateQuota } from './climate/climate-preparer.js'
import { ClimateYearsStore } from './climate/climate-years.store.js'
import { NIGHT_CELLS, cellsToFill, fill, fillLine } from './climate/fill.js'
import { FILL_WAITS, PatientArchive } from './climate/patient-archive.js'
import { lastFullYear } from './climate/years.js'
import { loadConfig } from './config/config.js'
import { failureCode } from './db/migrate-command.js'
import { withStorageTimeout } from './db/storage-timeout.js'
import { MetricsService } from './observability/metrics.service.js'
import { OpenMeteoClient } from './open-meteo/open-meteo.client.js'

// First adds the missing years of the climate archive (the map's cities from
// 1940 on), up to NIGHT_ARCHIVE_CALLS a run. With what is left of those calls
// it prepares the climate normals of the ERA5 cells of Polish places, the
// largest place first, up to NIGHT_CELLS a run:
//   node --env-file=.env dist/climate-fill.js [--archive-calls <n>] [--cells <n>]
// Cron runs it once a night (ensure-api.sh climate-fill). It shares the call
// budget with the API through the database, and waits out a full hour.
// Prints one line (no connection details); exit code 1 on failure.

const CELLS_TIMEOUT_MS = 30_000

const reasonOf = (err: unknown) => {
  const code = failureCode(err)
  return code === 'unknown' && err instanceof Error ? err.name : code
}
const fail = (err: unknown) => {
  console.log(`climate-fill: failed (${reasonOf(err)})`)
  process.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

/** A whole number from the command line, or `fallback` without one; null for anything else. */
const count = (value: string | undefined, fallback: number): number | null =>
  value === undefined ? fallback : /^\d+$/.test(value) ? Number(value) : null
const options = { 'archive-calls': { type: 'string' }, cells: { type: 'string' } } as const
let maxCalls: number | null = null
let maxCells: number | null = null
try {
  const { values } = parseArgs({ options })
  maxCalls = count(values['archive-calls'], NIGHT_ARCHIVE_CALLS)
  maxCells = count(values.cells, NIGHT_CELLS)
} catch {
  // An option of another name: the usage below.
}
if (maxCalls === null || maxCells === null) {
  console.log('climate-fill: failed (usage: [--archive-calls <n>] [--cells <n>])')
  process.exit(1)
}

let databaseUrl: string
try {
  databaseUrl = loadConfig(process.env).databaseUrl
} catch {
  console.log('climate-fill: failed (config)')
  process.exit(1)
}

// Same collation as the API's pool (database.module.ts).
const connection = await createConnection({
  uri: databaseUrl,
  charset: 'UTF8MB4_GENERAL_CI',
  connectTimeout: 10_000
})
connection.on('error', fail)
// One run at a time: a slow night must not overlap the next one. Held until the connection ends.
// Bounded like the API's storage queries: a database that accepts the
// connection but hangs fails the run in seconds, not at the cron's 3 h limit.
const [rows] = await withStorageTimeout(() =>
  connection.query("SELECT GET_LOCK(CONCAT('weatherhub_climate_fill_', DATABASE()), 0) AS ok")
)
if ((rows as { ok: number | null }[])[0]?.ok !== 1) {
  console.log('climate-fill: skipped (another run)')
  await connection.end()
  process.exit(0)
}

// Waiting out a full hour leaves the connection idle; a shared host's
// wait_timeout may be shorter. Longer than the 3 h ensure-api.sh allows.
await withStorageTimeout(() => connection.query('SET SESSION wait_timeout = 14400'))

const db = drizzle({ client: connection })
const budget = new BudgetService(db)
const client = new OpenMeteoClient(budget, new MetricsService())
const clock = () => Date.now()
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const archive = await fillArchive(
  new PatientArchive(client, clock, sleep, FILL_WAITS),
  new ClimateYearsStore(db),
  ARCHIVE_CELLS,
  lastFullYear(new Date()),
  maxCalls
)

/** Prepares the normals of `count` cells; what became of it, and the exit code. */
async function normals(count: number): Promise<[line: string, code: number]> {
  // Reads some 45,000 Polish places: more time than a single-row query.
  const cells = await withStorageTimeout(() => cellsToFill(db), CELLS_TIMEOUT_MS)
  if (cells === null) return ['normals skipped (no populations; import the places first)', 0]
  const preparer = new ClimatePreparer(
    client,
    new ClimateNormalsStore(db),
    budget,
    new ClimateQuota(),
    clock,
    sleep,
    FILL_WAITS
  )
  const result = await fill(preparer, cells, count)
  return [fillLine(result), result.status === 'failed' ? 1 : 0]
}

// The normals share the night with the archive, which comes first.
const cellsLeft = normalsAfter(archive, maxCells)
// What the archive did is in the line whatever becomes of the normals.
const [line, code] =
  cellsLeft > 0
    ? await normals(cellsLeft).catch(
        (err: unknown) => [`normals failed (${reasonOf(err)})`, 1] as const
      )
    : (['no normals this time', archive.status === 'failed' ? 1 : 0] as const)
console.log(`climate-fill: ${archiveLine(archive)}; ${line}`)
await connection.end()
process.exit(code)
