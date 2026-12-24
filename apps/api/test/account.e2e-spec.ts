import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema, statusResponseSchema } from '@weatherhub/shared'
import { createEmailVerificationToken } from 'better-auth/api'
import { drizzle } from 'drizzle-orm/mysql2'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import type { AuthSetup } from '../src/auth/auth-config.js'
import { createAuth } from '../src/auth/auth.js'
import type { MailSender } from '../src/auth/mail-sender.js'
import { HOURLY_TASKS, type HourlyTask } from '../src/collector/hourly-collector.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { ORIGIN, authConfig, mail, sessionCookie, startAccountApp } from './accounts.js'
import type { App } from './api-test-app.js'

/** The code of an error answer. */
const errorOf = (response: { body: unknown }) => apiErrorSchema.parse(response.body).error
const messageOf = (response: { body: unknown }) =>
  String(apiErrorSchema.parse(response.body).message)

let app: INestApplication<App>
afterEach(() => app.close())

/** The whole API with a database that does not answer. */
async function start(auth?: AuthSetup, send?: MailSender): Promise<App> {
  app = await startAccountApp('mysql://x:y@127.0.0.1:1/none', auth, send)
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
    expect(options.body).toEqual({
      password: false,
      google: false,
      github: false,
      mail: 'ok'
    })
    const status = await request(server).get('/api/status').expect(200)
    expect(statusResponseSchema.parse(status.body).accounts).toBe(setup.state)
  })
})

describe('accounts switched on', () => {
  it('answer 401 to a visitor without a session', async () => {
    const response = await request(await start())
      .get('/api/account')
      .expect(401)
    expect(errorOf(response)).toBe('not_signed_in')
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answer 503, not 401, when the database cannot check the session', async () => {
    const server = await start()
    const cookie = sessionCookie('some-token')
    const response = await request(server).get('/api/account').set('Cookie', cookie).expect(503)
    expect(errorOf(response)).toBe('accounts_unavailable')
    expect(response.headers['set-cookie']).toBeUndefined()
  })

  it.each(['sign-out', 'sign-out-everywhere'])(
    'answer 503 to %s, and keep the cookie, when the database cannot end the session',
    async (action) => {
      const response = await request(await start())
        .post(`/api/auth/${action}`)
        .set('Origin', ORIGIN)
        .set('Cookie', sessionCookie('some-token'))
        .send({ accountId: 'someone' })
        .expect(503)
      expect(errorOf(response)).toBe('accounts_unavailable')
      expect(response.headers['set-cookie']).toBeUndefined()
    }
  )

  it('answer 503 to everything about passwords, when the database is down', async () => {
    const config = { ...authConfig, mail }
    const server = await start({ state: 'on', config }, () => Promise.resolve())
    const [email, password, token] = ['jan@example.com', 'long enough', 'x'.repeat(24)]
    const link = await createEmailVerificationToken(authConfig.secret, email, undefined, 60, {
      userId: 'someone'
    })
    for (const [action, body] of Object.entries({
      'sign-up': { lang: 'pl', name: 'Jan', email, password },
      confirm: { token: link, password },
      'sign-in': { lang: 'pl', email, password },
      forgot: { lang: 'pl', email },
      reset: { token, password }
    })) {
      const response = await request(server)
        .post(`/api/auth/password/${action}`)
        .set('Origin', ORIGIN)
        .send(body)
      expect([action, response.status]).toEqual([action, 503])
      expect(errorOf(response)).toBe('accounts_unavailable')
    }
  })

  it('are cleaned of what has ended every hour, also while they are off', async () => {
    await start({ state: 'off' })
    const task = app
      .get<HourlyTask[]>(HOURLY_TASKS)
      .find(({ name }) => name === 'ended sessions and sign-ups')
    // The database is down here; for the collector that means: try again.
    await expect(task?.run()).rejects.toThrow(StorageUnavailableError)
  })

  it('answer 503 to everything about passwords without the settings for mail', async () => {
    const response = await request(await start())
      .post('/api/auth/password/forgot')
      .set('Origin', ORIGIN)
      .send({ lang: 'pl', email: 'jan@example.com' })
      .expect(503)
    expect(errorOf(response)).toBe('accounts_unavailable')
  })

  it('refuse every change that does not say it comes from the site', async () => {
    const server = await start()
    const docs = await request(server).get('/api/docs-json').expect(200)
    const { paths } = docs.body as { paths: Record<string, Record<string, unknown>> }
    const changes = Object.entries(paths)
      .filter(([path]) => /^\/api\/(account|auth)\b/.test(path))
      .flatMap(([path, methods]) => Object.keys(methods).map((method) => ({ method, path })))
      .filter(({ method }) => method !== 'get')
    expect(changes.length).toBeGreaterThanOrEqual(4)
    for (const { method, path } of changes) {
      const url = path.replace(/\{\w+\}/g, 'x')
      const response = await request(server)[method as 'post'](url)
      expect(response.status, `${method} ${path}`).toBe(403)
    }
  })

  it('refuse changes sent by other sites', async () => {
    const server = await start()
    const post = () => request(server).post('/api/auth/sign-out')
    expect(errorOf(await post().expect(403))).toBe('cross_site_request')
    await post().set('Origin', 'https://neighbour.example').expect(403)
    await post().set('Origin', ORIGIN).set('Sec-Fetch-Site', 'same-site').expect(403)
    await post().set('Origin', ORIGIN).set('Sec-Fetch-Site', 'same-origin').expect(204)
  })

  it('open none of the routes Better Auth brings along', async () => {
    const server = await start()
    const auth = createAuth(authConfig, drizzle.mock())
    const paths = Object.values(auth.api).flatMap((endpoint) => {
      const { path, options } = endpoint as { path?: string; options?: { method?: unknown } }
      const methods = [options?.method ?? 'GET'].flat() as string[]
      return path ? methods.map((method) => [method, path] as const) : []
    })
    expect(paths.length).toBeGreaterThan(20)
    const open: string[] = []
    for (const [method, path] of paths) {
      const url = `/api/auth${path.replace(/:\w+/g, 'x')}`
      const call =
        method === 'GET' ? request(server).get(url) : request(server).post(url).send({ lang: 'pl' })
      const response = await call.set('Origin', ORIGIN)
      const { status } = response
      // Our own routes for a provider take its name from the same place.
      const unknownProvider = status === 400 && /^provider: /.test(messageOf(response))
      if (status !== 404 && !unknownProvider) open.push(`${method} ${path}`)
    }
    expect(open).toEqual(['POST /sign-out'])
  })
})
