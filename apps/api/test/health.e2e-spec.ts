import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { HealthResponse } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { APP_CONFIG, type AppConfig } from '../src/config/config.js'
import { DbHealth } from '../src/db/db-health.js'
import { HealthController } from '../src/health/health.controller.js'

/** The HTTP server type supertest accepts. */
type App = Parameters<typeof request>[0]

const config: AppConfig = { databaseUrl: 'mysql://unused', port: 3001, version: '9.9.9' }

async function createApp(dbUp: boolean): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [
      { provide: DbHealth, useValue: { check: () => Promise.resolve(dbUp) } },
      { provide: APP_CONFIG, useValue: config }
    ]
  }).compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>()
  app.setGlobalPrefix('api')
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
