import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, migrationsFolder, openTestDb, type TestDb } from '../../test/int-db.js'
import { runMigrations } from './run-migrations.js'

const TABLES = ['cache_entries', 'upstream_block', 'upstream_budget']

let testDb: TestDb
beforeAll(async () => {
  testDb = await openTestDb()
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'upstream_budget'))

async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  const [result] = await testDb.db.execute(query)
  return result as unknown as T[]
}

const tableNames = () =>
  rows<{ name: string }>(sql`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name IN (${sql.join(TABLES, sql`, `)})
    ORDER BY table_name`)

async function definitions(): Promise<string[]> {
  const result: string[] = []
  for (const table of TABLES) {
    const [row] = await rows<{ 'Create Table': string }>(
      sql`SHOW CREATE TABLE ${sql.identifier(table)}`
    )
    result.push(row!['Create Table'])
  }
  return result
}

describe('migrations against MariaDB', () => {
  it('create the three tables', async () => {
    expect((await tableNames()).map((row) => row.name)).toEqual(TABLES)
  })

  it('change nothing when run again', async () => {
    const before = await definitions()
    const applied = () => rows<{ id: number }>(sql`SELECT id FROM __drizzle_migrations`)
    const appliedBefore = await applied()
    await runMigrations(testDb.db, migrationsFolder)
    expect(await definitions()).toEqual(before)
    expect(await applied()).toEqual(appliedBefore)
  })

  it('can be repeated after a run that stopped halfway', async () => {
    // MariaDB DDL is not transactional: a failed run leaves some tables behind
    // and no record in __drizzle_migrations.
    await testDb.db.execute(sql`DROP TABLE upstream_block`)
    await testDb.db.execute(sql`DELETE FROM __drizzle_migrations`)
    await runMigrations(testDb.db, migrationsFolder)
    expect((await tableNames()).map((row) => row.name)).toEqual(TABLES)
  })

  it('adds up the budget cost of one window', async () => {
    const add = () =>
      testDb.db.execute(sql`INSERT INTO upstream_budget (window_kind, window_start, cost)
        VALUES ('minute', '2026-12-17 10:00:00', 1.5)
        ON DUPLICATE KEY UPDATE cost = cost + 1.5`)
    await add()
    await add()
    const [row] = await rows<{ cost: string }>(sql`SELECT cost FROM upstream_budget`)
    expect(row!.cost).toBe('3.0000')
  })
})
