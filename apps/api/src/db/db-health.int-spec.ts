import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { describe, expect, it } from 'vitest'
import { DatabaseModule } from './database.module.js'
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

  it('is down within 3 seconds when the server refuses the connection', async () => {
    const started = Date.now()
    await expect(checkWith('mysql://x:y@127.0.0.1:1/none')).resolves.toBe(false)
    expect(Date.now() - started).toBeLessThan(3000)
  })
})
