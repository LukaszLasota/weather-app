import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { migrateCommand } from './db/migrate-command.js'
import { runMigrations } from './db/run-migrations.js'

// Applies the migrations in ../drizzle (next to dist/ in a release) to
// DATABASE_URL. Run by the deploy before the new release starts.
const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

const { exitCode, line } = await migrateCommand(process.env, async (databaseUrl) => {
  // Same collation as the API's pool (database.module.ts).
  const connection = await createConnection({
    uri: databaseUrl,
    charset: 'UTF8MB4_GENERAL_CI',
    connectTimeout: 10_000
  })
  try {
    await runMigrations(drizzle({ client: connection }), migrationsFolder)
  } finally {
    await connection.end()
  }
})
console.log(line)
// Exit even when a timed-out query still holds the connection open.
process.exit(exitCode)
