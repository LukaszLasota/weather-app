import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { BudgetService } from './budget/budget.service.js'
import { ClimateNormalsStore } from './climate/climate-normals.store.js'
import { ClimatePreparer, ClimateQuota, FILL_WAITS } from './climate/climate-preparer.js'
import { NIGHT_CELLS, cellsToFill, fill, fillLine } from './climate/fill.js'
import { loadConfig } from './config/config.js'
import { failureCode } from './db/migrate-command.js'
import { withStorageTimeout } from './db/storage-timeout.js'
import { MetricsService } from './observability/metrics.service.js'
import { OpenMeteoClient } from './open-meteo/open-meteo.client.js'

// Prepares the climate normals of the ERA5 cells of Polish places, the
// largest place first, up to NIGHT_CELLS a run:
//   node --env-file=.env dist/climate-fill.js [--cells <n>]
// Cron runs it once a night (ensure-api.sh climate-fill). It shares the call
// budget with the API through the database, and waits out a full hour.
// Prints one line (no connection details); exit code 1 on failure.

const CELLS_TIMEOUT_MS = 30_000

const fail = (err: unknown) => {
  const code = failureCode(err)
  console.log(
    `climate-fill: failed (${code === 'unknown' && err instanceof Error ? err.name : code})`
  )
  process.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

const args = process.argv.slice(2)
const maxCells = args.length === 0 ? NIGHT_CELLS : args[0] === '--cells' ? Number(args[1]) : NaN
if (!(Number.isInteger(maxCells) && maxCells > 0 && args.length <= 2)) {
  console.log('climate-fill: failed (usage: [--cells <n>])')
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
const preparer = new ClimatePreparer(
  new OpenMeteoClient(budget, new MetricsService()),
  new ClimateNormalsStore(db),
  budget,
  new ClimateQuota(),
  () => Date.now(),
  (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  FILL_WAITS
)
// Reads some 45,000 Polish places: more time than a single-row query.
const cells = await withStorageTimeout(() => cellsToFill(db), CELLS_TIMEOUT_MS)
if (cells === null) {
  console.log('climate-fill: skipped (no populations; import the places first)')
  await connection.end()
  process.exit(0)
}
const result = await fill(preparer, cells, maxCells)
console.log(fillLine(result))
await connection.end()
process.exit(result.status === 'failed' ? 1 : 0)
