import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/mysql2'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createPool } from 'mysql2/promise'
import { runMigrations } from '../src/db/run-migrations.js'

export const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

/**
 * TEST_DATABASE_URL, checked to name a database ending in `_test`: the tests
 * empty tables, so they must never run against the app's database.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL
  if (!url) throw new Error('TEST_DATABASE_URL must be set for integration tests')
  const name = decodeURIComponent(new URL(url).pathname.slice(1))
  if (!name.endsWith('_test'))
    throw new Error('TEST_DATABASE_URL must name a database ending in _test')
  return url
}

export interface TestDb {
  db: MySql2Database
  close: () => Promise<void>
}

/** A pool on the test database with every migration applied. */
export async function openTestDb(): Promise<TestDb> {
  const pool = createPool({
    uri: testDatabaseUrl(),
    charset: 'UTF8MB4_GENERAL_CI',
    connectionLimit: 2
  })
  const db = drizzle({ client: pool })
  try {
    await runMigrations(db, migrationsFolder)
  } catch (err) {
    await pool.end()
    throw err
  }
  return { db, close: () => pool.end() }
}

/** Empties the given tables (names from schema.ts, never user input). */
export async function clearTables(db: MySql2Database, ...tables: string[]): Promise<void> {
  for (const table of tables) await db.execute(sql`DELETE FROM ${sql.identifier(table)}`)
}
