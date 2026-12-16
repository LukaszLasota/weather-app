import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { describe, expect, it } from 'vitest'
import { DatabaseModule, DRIZZLE } from './database.module.js'
import { DbHealth } from './db-health.js'

// Runs against a real database: `ddev exec pnpm test:int`, or the CI service.
async function startWith(databaseUrl: string): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [DatabaseModule.forRoot(databaseUrl)]
  }).compile()
  const app = moduleRef.createNestApplication()
  await app.init()
  return app
}

async function checkWith(databaseUrl: string): Promise<boolean> {
  const app = await startWith(databaseUrl)
  try {
    return await app.get(DbHealth).check()
  } finally {
    await app.close()
  }
}

describe('DbHealth against MariaDB', () => {
  it('is up with the configured DATABASE_URL', async () => {
    const url = process.env.DATABASE_URL
    expect(url, 'DATABASE_URL must be set for integration tests').toBeTruthy()
    await expect(checkWith(url!)).resolves.toBe(true)
  })

  it('closes the pool when the app shuts down', async () => {
    const app = await startWith(process.env.DATABASE_URL!)
    const health = app.get(DbHealth)
    await expect(health.check()).resolves.toBe(true)
    await app.close()
    await expect(health.check()).resolves.toBe(false)
  })

  it('talks utf8mb4 to a utf8mb4 database', async () => {
    const app = await startWith(process.env.DATABASE_URL!)
    try {
      const db = app.get<MySql2Database>(DRIZZLE)
      // Not @@collation_connection: DDEV overrides it with init_connect. Columns
      // take the database's collation, and that one matches everywhere.
      const [rows] = await db.execute(
        sql`SELECT @@character_set_connection AS connection, @@character_set_database AS db,
          @@collation_database AS collation`
      )
      // The production database must be altered to match (README "Deployment").
      expect(rows).toEqual([
        { connection: 'utf8mb4', db: 'utf8mb4', collation: 'utf8mb4_general_ci' }
      ])
    } finally {
      await app.close()
    }
  })

  it('sets the connection collation from the pool options', async (ctx) => {
    const app = await startWith(process.env.DATABASE_URL!)
    try {
      const db = app.get<MySql2Database>(DRIZZLE)
      const [rows] = await db.execute(
        sql`SELECT @@collation_connection AS collation, @@init_connect AS initConnect`
      )
      const [{ collation, initConnect }] = rows as unknown as [
        { collation: string; initConnect: string }
      ]
      // DDEV's init_connect overrides it; CI's MariaDB has none, so CI checks it.
      if (initConnect) ctx.skip('init_connect sets the connection collation')
      // Without the pool's charset option mysql2 picks utf8mb4_unicode_ci.
      expect(collation).toBe('utf8mb4_general_ci')
    } finally {
      await app.close()
    }
  })

  it('is down within 3 seconds when the server refuses the connection', async () => {
    const started = Date.now()
    await expect(checkWith('mysql://x:y@127.0.0.1:1/none')).resolves.toBe(false)
    expect(Date.now() - started).toBeLessThan(3000)
  })
})
