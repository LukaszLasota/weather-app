import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { failureCode, migrateCommand } from './db/migrate-command.js'
import { runMigrations } from './db/run-migrations.js'

// Applies the migrations in ../drizzle (next to dist/ in a release) to
// DATABASE_URL. Run by the deploy before the new release starts.
const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

// Whatever goes wrong outside the awaited migration (a dropped connection
// between queries) still prints one line, never a stack with connection details.
const fail = (err: unknown) => {
  console.log(`migrate: failed (${failureCode(err)})`)
  process.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

const { exitCode, line } = await migrateCommand(process.env, async (databaseUrl) => {
  // Same collation as the API's pool (database.module.ts).
  const connection = await createConnection({
    uri: databaseUrl,
    charset: 'UTF8MB4_GENERAL_CI',
    connectTimeout: 10_000
  })
  // Without a listener an error between queries would be thrown as an event.
  connection.on('error', fail)
  try {
    await runMigrations(drizzle({ client: connection }), migrationsFolder)
  } finally {
    await connection.end()
  }
})
console.log(line)
// Exit even when a timed-out query still holds the connection open.
process.exit(exitCode)
