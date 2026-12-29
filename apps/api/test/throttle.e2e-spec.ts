import { Controller, Get, type INestApplication, Module } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppModule, REQUESTS_PER_MINUTE } from '../src/app.module.js'
import type { AppConfig } from '../src/config/config.js'
import { configureApp } from '../src/configure-app.js'
import { DbHealth } from '../src/db/db-health.js'
import { type RequestContext, currentRequest } from '../src/http/request-context.js'

type App = Parameters<typeof request>[0]

/** A route like the ones that may call the source; it shows the request context. */
@Controller('test-context')
class ContextController {
  @Get()
  get(): RequestContext | undefined {
    return currentRequest()
  }

  /** The context must survive awaits and timers (background refreshes rely on it). */
  @Get('later')
  async later(): Promise<RequestContext | undefined> {
    await new Promise((resolve) => setTimeout(resolve, 5))
    return currentRequest()
  }
}

@Controller('test-other')
class OtherController {
  @Get()
  get(): string {
    return 'ok'
  }
}

@Module({ controllers: [ContextController, OtherController] })
class TestRoutesModule {}

const config: AppConfig = {
  databaseUrl: 'mysql://x:y@127.0.0.1:1/none',
  port: 3001,
  version: '9.9.9',
  auth: { state: 'off' },
  push: { state: 'off' }
}

let app: INestApplication<App>

beforeEach(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config), TestRoutesModule]
  })
    .overrideProvider(DbHealth)
    .useValue({ check: () => Promise.resolve(true) })
    .compile()
  app = moduleRef.createNestApplication<INestApplication<App>>()
  configureApp(app)
  await app.init()
})
afterEach(async () => {
  await app.close()
})

const get = (path: string, forwardedFor?: string) => {
  const req = request(app.getHttpServer()).get(path)
  return forwardedFor ? req.set('X-Forwarded-For', forwardedFor) : req
}

describe('per-IP request limit', () => {
  it('answers the 61st request in a minute from one client with 429 and Retry-After', async () => {
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++)
      await get('/api/test-context', '198.51.100.7').expect(200)
    const refused = await get('/api/test-context', '198.51.100.7').expect(429)
    const retryAfter = Number(refused.headers['retry-after'])
    expect(retryAfter).toBeGreaterThan(0)
    expect(retryAfter).toBeLessThanOrEqual(60)
    expect(refused.body).toMatchObject({ statusCode: 429 })

    // Another client, behind the same proxy, still gets through.
    await get('/api/test-context', '198.51.100.8').expect(200)
  })

  it('shares one limit across routes for a client', async () => {
    for (let i = 0; i < REQUESTS_PER_MINUTE / 2; i++) {
      await get('/api/test-context', '198.51.100.7').expect(200)
      await get('/api/test-other', '198.51.100.7').expect(200)
    }
    await get('/api/test-other', '198.51.100.7').expect(429)
  })

  it('does not limit /api/health', async () => {
    for (let i = 0; i <= REQUESTS_PER_MINUTE; i++)
      await get('/api/health', '198.51.100.7').expect(200)
  })

  it('gives each request its own id and the forwarded client address', async () => {
    const first = await get('/api/test-context', '198.51.100.7').expect(200)
    const second = await get('/api/test-context', '198.51.100.7').expect(200)
    const a = first.body as RequestContext
    const b = second.body as RequestContext
    expect(a.clientIp).toBe('198.51.100.7')
    expect(a.requestId).toMatch(/^[0-9a-f-]{36}$/)
    expect(a.requestId).not.toBe(b.requestId)
  })

  it('keeps the context after an await in the handler', async () => {
    const response = await get('/api/test-context/later', '198.51.100.9').expect(200)
    expect((response.body as RequestContext).clientIp).toBe('198.51.100.9')
  })
})
