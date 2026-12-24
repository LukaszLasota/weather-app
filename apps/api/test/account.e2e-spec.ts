import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { apiErrorSchema, statusResponseSchema } from '@weatherhub/shared'
import { drizzle } from 'drizzle-orm/mysql2'
import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { AppModule } from '../src/app.module.js'
import type { AuthConfig, AuthSetup } from '../src/auth/auth-config.js'
import { createAuth } from '../src/auth/auth.js'
import { configureApp } from '../src/configure-app.js'
import type { App } from './api-test-app.js'

const ORIGIN = 'https://weather.example'
const SECRET = 's'.repeat(32)
const config: AuthConfig = {
  origin: ORIGIN,
  secret: SECRET,
  google: null,
  github: null,
  mail: null
}
const on: AuthSetup = { state: 'on', config }

/** The code of an error answer. */
const errorOf = (response: { body: unknown }) => apiErrorSchema.parse(response.body).error

let app: INestApplication<App>
afterEach(() => app.close())

/** The whole API with a database that does not answer. */
async function start(auth: AuthSetup): Promise<App> {
  const databaseUrl = 'mysql://x:y@127.0.0.1:1/none'
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot({ databaseUrl, port: 3001, version: '9.9.9', auth })]
  }).compile()
  app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false })
  configureApp(app)
  await app.init()
  return app.getHttpServer()
}

describe('accounts switched off or misconfigured', () => {
  it.each<AuthSetup>([
    { state: 'off' },
    { state: 'misconfigured', problems: ['APP_ORIGIN is not set'] }
  ])('say so with 503, never 401 ($state)', async (setup) => {
    const server = await start(setup)
    const account = await request(server).get('/api/account').expect(503)
    expect(errorOf(account)).toBe('accounts_unavailable')
    expect(account.headers['cache-control']).toBe('no-store')
    await request(server).post('/api/auth/sign-out').set('Origin', ORIGIN).expect(503)

    const options = await request(server).get('/api/account/options').expect(200)
    expect(options.body).toEqual({ password: false, google: false, github: false })
    const status = await request(server).get('/api/status').expect(200)
    expect(statusResponseSchema.parse(status.body).accounts).toBe(setup.state)
  })
})

describe('accounts switched on', () => {
  it('answer 401 to a visitor without a session', async () => {
    const response = await request(await start(on))
      .get('/api/account')
      .expect(401)
    expect(errorOf(response)).toBe('not_signed_in')
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answer 503, not 401, when the database cannot check the session', async () => {
    const server = await start(on)
    const cookie = signedCookie('some-token')
    const response = await request(server).get('/api/account').set('Cookie', cookie).expect(503)
    expect(errorOf(response)).toBe('accounts_unavailable')
    expect(response.headers['set-cookie']).toBeUndefined()
  })

  it.each(['sign-out', 'sign-out-everywhere'])(
    'answer 503 to %s, and keep the cookie, when the database cannot end the session',
    async (action) => {
      const response = await request(await start(on))
        .post(`/api/auth/${action}`)
        .set('Origin', ORIGIN)
        .set('Cookie', signedCookie('some-token'))
        .expect(503)
      expect(errorOf(response)).toBe('accounts_unavailable')
      expect(response.headers['set-cookie']).toBeUndefined()
    }
  )

  it('refuse every change that does not say it comes from the site', async () => {
    const server = await start(on)
    const docs = await request(server).get('/api/docs-json').expect(200)
    const { paths } = docs.body as { paths: Record<string, Record<string, unknown>> }
    const changes = Object.entries(paths)
      .filter(([path]) => /^\/api\/(account|auth)\b/.test(path))
      .flatMap(([path, methods]) => Object.keys(methods).map((method) => ({ method, path })))
      .filter(({ method }) => method !== 'get')
    expect(changes.length).toBeGreaterThanOrEqual(2)
    for (const { method, path } of changes) {
      const url = path.replace(/\{\w+\}/g, 'x')
      const response = await request(server)[method as 'post'](url)
      expect(response.status, `${method} ${path}`).toBe(403)
    }
  })

  it('refuse changes sent by other sites', async () => {
    const server = await start(on)
    const post = () => request(server).post('/api/auth/sign-out')
    expect(errorOf(await post().expect(403))).toBe('cross_site_request')
    await post().set('Origin', 'https://neighbour.example').expect(403)
    await post().set('Origin', ORIGIN).set('Sec-Fetch-Site', 'same-site').expect(403)
    await post().set('Origin', ORIGIN).set('Sec-Fetch-Site', 'same-origin').expect(204)
  })

  it('open none of the routes Better Auth brings along', async () => {
    const server = await start(on)
    const auth = createAuth(config, drizzle.mock())
    const paths = Object.values(auth.api).flatMap((endpoint) => {
      const { path, options } = endpoint as { path?: string; options?: { method?: unknown } }
      const methods = [options?.method ?? 'GET'].flat() as string[]
      return path ? methods.map((method) => [method, path] as const) : []
    })
    expect(paths.length).toBeGreaterThan(20)
    const open: string[] = []
    for (const [method, path] of paths) {
      const url = `/api/auth${path.replace(/:\w+/g, 'x')}`
      const call = method === 'GET' ? request(server).get(url) : request(server).post(url)
      const { status } = await call.set('Origin', ORIGIN)
      if (status !== 404) open.push(`${method} ${path}`)
    }
    expect(open).toEqual(['POST /sign-out'])
  })
})

/** A session cookie signed like Better Auth's. */
function signedCookie(token: string): string {
  const signature = createHmac('sha256', SECRET).update(token).digest('base64')
  return `__Host-weatherhub.session_token=${encodeURIComponent(`${token}.${signature}`)}`
}
