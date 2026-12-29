import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { HealthResponse } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { AppModule } from '../src/app.module.js'
import type { AppConfig } from '../src/config/config.js'
import { configureApp } from '../src/configure-app.js'
import { DbHealth } from '../src/db/db-health.js'

/** The HTTP server type supertest accepts. */
type App = Parameters<typeof request>[0]

// The pool connects lazily, so the real AppModule starts without a database.
const config: AppConfig = {
  databaseUrl: 'mysql://x:y@127.0.0.1:1/none',
  port: 3001,
  version: '9.9.9',
  auth: { state: 'off' },
  push: { state: 'off' }
}

/** The real AppModule and app setup, with only the database check stubbed. */
async function createApp(dbUp: boolean): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
    .overrideProvider(DbHealth)
    .useValue({ check: () => Promise.resolve(dbUp) })
    .compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>()
  configureApp(app)
  await app.init()
  return app
}

describe('GET /api/health', () => {
  let app: INestApplication<App> | undefined

  afterEach(async () => {
    await app?.close()
  })

  it('returns 200 and status ok when the database is up', async () => {
    app = await createApp(true)
    const response = await request(app.getHttpServer()).get('/api/health').expect(200)
    const body = response.body as HealthResponse
    expect(body).toMatchObject({ status: 'ok', db: 'up', version: '9.9.9' })
    expect(Date.parse(body.time)).not.toBeNaN()
  })

  it('returns 503 with the same shape and status degraded when the database is down', async () => {
    app = await createApp(false)
    const response = await request(app.getHttpServer()).get('/api/health').expect(503)
    const body = response.body as HealthResponse
    expect(Object.keys(body).sort()).toEqual(['db', 'status', 'time', 'version'])
    expect(body).toMatchObject({ status: 'degraded', db: 'down', version: '9.9.9' })
    expect(Date.parse(body.time)).not.toBeNaN()
  })
})
