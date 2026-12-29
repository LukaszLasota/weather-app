import type { INestApplication } from '@nestjs/common'
import {
  type SignInProvider,
  accountExportSchema,
  accountSchema,
  apiErrorSchema,
  signInMethodsSchema,
  signInRedirectSchema
} from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ORIGIN,
  addSignedIn,
  authConfig,
  setCookies,
  startAccountApp
} from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { JPEG, PNG, stubProviders } from '../../test/providers.js'
import { notify } from '../../test/push.js'
import {
  authAccounts,
  authVerifications,
  pushTargets,
  sessions,
  userAvatars,
  users
} from '../db/schema.js'
import { AccountStore } from './account-store.js'
import { LastSignInMethodError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { createAuth } from './auth.js'
import { AvatarStore } from './avatar-store.js'
import { MailLimits } from './mail-limits.js'

const google = { clientId: 'google-id', clientSecret: 'google-secret' }
const github = { clientId: 'github-id', clientSecret: 'github-secret' }
const PICTURE = 'https://lh3.googleusercontent.com/a/abc=s400-c'
const GITHUB_PICTURE = 'https://avatars.githubusercontent.com/u/7?v=4'
const JAN = { id: '107', email: 'Jan@example.com', picture: PICTURE }
const JAN_GITHUB = { id: '7', email: 'jan@example.com', picture: GITHUB_PICTURE }

let testDb: TestDb
let app: INestApplication<App>
let providers: ReturnType<typeof stubProviders>
/** A visitor's address of its own for each test, so they do not share one request limit. */
let visitor = 0
beforeAll(async () => {
  testDb = await openTestDb()
  app = await startAccountApp(testDatabaseUrl(), {
    state: 'on',
    config: { ...authConfig, google, github }
  })
  providers = stubProviders()
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await app.close()
  await testDb.close()
})
beforeEach(async () => {
  visitor++
  providers.reset()
  await clearTables(testDb.db, 'users', 'auth_verifications')
})

type Method = 'get' | 'post' | 'delete'
const send = (method: Method, path: string, cookie = '') => {
  const agent = request(app.getHttpServer())
  const headers = { 'X-Forwarded-For': `203.0.113.${visitor}`, Origin: ORIGIN, Cookie: cookie }
  return agent[method](`/api${path}`).set(headers)
}

const errorOf = (response: { body: unknown }) => apiErrorSchema.parse(response.body).error
/** The cookies a browser would send after this answer. */
const kept = (response: { headers: Record<string, unknown> }) =>
  setCookies(response)
    .filter((cookie) => !cookie.includes('Max-Age=0'))
    .map((cookie) => cookie.split(';')[0])
    .join('; ')

/** Presses the button of a provider, for a new sign-in or a link; the browser is then there. */
async function leave(path: string, cookie = '', body: object = { lang: 'pl' }) {
  const response = await send('post', path, cookie).send(body).expect(200)
  const url = new URL(signInRedirectSchema.parse(response.body).url)
  const browser = [cookie, kept(response)].filter(Boolean).join('; ')
  return { url, browser, state: url.searchParams.get('state')! }
}

const comeBack = (provider: SignInProvider, query: object, cookie: string) =>
  send('get', `/auth/callback/${provider}`, cookie).query(query).expect(302)

async function signIn(provider: SignInProvider, { cookie = '', lang = 'pl' } = {}) {
  const { browser, state } = await leave(`/auth/sign-in/${provider}`, cookie, { lang })
  return comeBack(provider, { code: 'code', state }, browser)
}

/** The account that a page opened with this cookie shows. */
const shown = async (cookie: string) =>
  accountSchema.parse((await send('get', '/account', cookie).expect(200)).body).id

const leaveToLink = async (provider: SignInProvider, cookie: string) =>
  leave(`/account/sign-in-methods/${provider}`, cookie, {
    lang: 'pl',
    accountId: await shown(cookie)
  })

async function link(provider: SignInProvider, cookie: string) {
  const { browser, state } = await leaveToLink(provider, cookie)
  return comeBack(provider, { code: 'code', state }, browser)
}

const counts = async () => ({
  users: await testDb.db.$count(users),
  methods: await testDb.db.$count(authAccounts),
  sessions: await testDb.db.$count(sessions)
})
const NOTHING = { users: 0, methods: 0, sessions: 0 }

const methodsOf = async (cookie: string) => {
  const response = await send('get', '/account/sign-in-methods', cookie).expect(200)
  return signInMethodsSchema.parse(response.body).methods.map(({ method }) => method)
}

describe('starting a sign-in', () => {
  it('sends to Google, writes nothing, and ties the way back to this browser', async () => {
    const { url, browser } = await leave('/auth/sign-in/google')
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'google-id',
      redirect_uri: `${ORIGIN}/api/auth/callback/google`,
      scope: 'email profile openid',
      prompt: 'select_account',
      code_challenge_method: 'S256'
    })
    expect(url.searchParams.has('include_granted_scopes')).toBe(false)
    expect(browser).toMatch(/^__Host-weatherhub\.oauth_state=[^;]+$/)
    expect(await counts()).toEqual(NOTHING)
    expect(await testDb.db.$count(authVerifications)).toBe(0)
  })

  it('asks GitHub for the address only', async () => {
    const { url } = await leave('/auth/sign-in/github')
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(url.searchParams.get('scope')).toBe('user:email')
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/github`)
  })

  it('is refused from another site, for an unknown provider and without a language', async () => {
    const response = await send('post', '/auth/sign-in/google')
      .set('Origin', 'https://evil.example')
      .send({ lang: 'pl' })
      .expect(403)
    expect(errorOf(response)).toBe('cross_site_request')
    await send('post', '/auth/sign-in/facebook').send({ lang: 'pl' }).expect(400)
    await send('post', '/auth/sign-in/google').send({ lang: '//evil.example' }).expect(400)
  })

  it('has no way around the state', async () => {
    const auth = createAuth({ ...authConfig, google, github }, testDb.db)
    for (const provider of ['google', 'github'] as const) {
      const attempt = auth.api.signInSocial({ body: { provider, idToken: { token: 'x.y.z' } } })
      await expect(attempt).rejects.toMatchObject({ body: { code: 'ID_TOKEN_NOT_SUPPORTED' } })
    }
  })
})

describe('coming back signed in', () => {
  it('opens an account on the first visit, with our own copy of the photo', async () => {
    providers.google(JAN)
    const response = await signIn('google')
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/`)
    expect(response.headers['cache-control']).toBe('no-store')

    const account = await send('get', '/account', kept(response)).expect(200)
    expect(accountSchema.parse(account.body)).toMatchObject({
      name: 'Jan Kowalski',
      email: 'jan@example.com',
      image: '/api/account/avatar'
    })
    expect(providers.calls).toEqual([
      'https://oauth2.googleapis.com/token',
      'https://lh3.googleusercontent.com/a/abc=s96-c'
    ])
    const avatar = await send('get', '/account/avatar', kept(response)).expect(200)
    expect(avatar.body).toEqual(PNG)
    expect(avatar.headers).toMatchObject({
      'content-type': 'image/png',
      'content-length': String(PNG.length),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin'
    })
    expect(await methodsOf(kept(response))).toEqual(['google'])
  })

  it('works with GitHub too, in the other language and without a name there', async () => {
    providers.github(JAN_GITHUB)
    const response = await signIn('github', { lang: 'en' })
    expect(response.headers.location).toBe(`${ORIGIN}/en/account/`)
    const account = await send('get', '/account', kept(response)).expect(200)
    expect(account.body).toMatchObject({ name: 'jank', email: 'jan@example.com' })
    expect(providers.calls.at(-1)).toBe('https://avatars.githubusercontent.com/u/7?v=4&s=96')
  })

  it('finds the same account next time, and ends the session it replaces', async () => {
    providers.google(JAN)
    const first = kept(await signIn('google'))
    providers.google({ ...JAN, email: 'new-address@example.com', name: 'Someone Else' })
    const second = kept(await signIn('google', { cookie: first }))
    expect(await counts()).toEqual({ users: 1, methods: 1, sessions: 1 })
    await send('get', '/account', first).expect(401)
    const account = await send('get', '/account', second).expect(200)
    expect(account.body).toMatchObject({ name: 'Jan Kowalski', email: 'jan@example.com' })
  })

  it('keeps the notifications of this device when the same person signs in again', async () => {
    providers.google(JAN)
    const first = kept(await signIn('google'))
    const [session] = await testDb.db.select().from(sessions)
    await notify(testDb.db, { id: session!.userId, sessionId: session!.id })
    const second = kept(await signIn('google', { cookie: first }))
    const [now, ...others] = await testDb.db.select().from(sessions)
    expect(others).toEqual([])
    expect(now!.id).not.toBe(session!.id)
    expect(await testDb.db.select().from(pushTargets)).toMatchObject([{ sessionId: now!.id }])
    // Someone else in the same browser does not get them.
    providers.google({ ...JAN, id: '999', email: 'ola@example.com' })
    await signIn('google', { cookie: second })
    expect(await testDb.db.$count(pushTargets)).toBe(0)
  })

  it('keeps the name of the browser with the session', async () => {
    providers.google(JAN)
    const { browser, state } = await leave('/auth/sign-in/google')
    await comeBack('google', { code: 'code', state }, browser).set(
      'User-Agent',
      'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'
    )
    const rows = await testDb.db.select().from(sessions)
    expect(rows.map(({ device }) => device)).toEqual(['Firefox, Linux'])
  })

  it('keeps no token of the provider anywhere', async () => {
    providers.google(JAN)
    await signIn('google')
    const rows = [await testDb.db.select().from(authAccounts), await testDb.db.select().from(users)]
    expect(JSON.stringify(rows)).not.toMatch(/secret-|googleusercontent/)
  })

  it('cuts a very long name, and makes one from the address when there is none', async () => {
    providers.google({ ...JAN, name: '🌧'.repeat(300) })
    await signIn('google')
    providers.google({ id: '108', email: 'ola.nowak@example.com', name: ' ' })
    await signIn('google')
    const names = (await testDb.db.select({ name: users.name }).from(users)).map(({ name }) => name)
    expect(names.sort()).toEqual(['ola.nowak', '🌧'.repeat(100)])
  })
})

describe('coming back without being signed in', () => {
  const signInPage = (error: string, lang = 'pl') =>
    `${ORIGIN}/${lang}/account/sign-in/?error=${error}`

  it.each([
    ['google', { verified: false }],
    ['google', { email: undefined }],
    ['github', { verified: false }],
    ['github', { email: null }]
  ] as const)('writes nothing without a confirmed address: %s %o', async (provider, missing) => {
    // Whose pending registration it is, an unconfirmed address does not show either.
    const waiting = await addPending('jan@example.com')
    providers[provider]({ ...(provider === 'google' ? JAN : JAN_GITHUB), ...missing })
    const response = await signIn(provider)
    expect(response.headers.location).toBe(signInPage('email_not_verified'))
    expect(kept(response)).toBe('')
    expect(await testDb.db.select({ id: users.id }).from(users)).toEqual([{ id: waiting }])
    expect(await counts()).toEqual({ users: 1, methods: 1, sessions: 0 })
  })

  it('says so when the person changed their mind at the provider', async () => {
    const { browser, state } = await leave('/auth/sign-in/github', '', { lang: 'en' })
    const refusal = { error: 'access_denied', error_description: 'The user said no', state }
    const response = await comeBack('github', refusal, browser)
    expect(response.headers.location).toBe(signInPage('cancelled', 'en'))
    expect(providers.calls).toEqual([])
  })

  it('refuses a state from another sign-in, and a way back without its cookie', async () => {
    providers.google(JAN)
    const mine = await leave('/auth/sign-in/google', '', { lang: 'en' })
    const other = await leave('/auth/sign-in/google')
    const swapped = await comeBack('google', { code: 'code', state: other.state }, mine.browser)
    expect(swapped.headers.location).toBe(signInPage('expired', 'en'))

    const { state } = mine
    for (const [headers, lang] of [
      [{ Cookie: 'i18n_redirected=pl', 'Accept-Language': 'en' }, 'pl'],
      [{ 'Accept-Language': 'pl-PL,pl;q=0.9' }, 'pl'],
      [{ 'Accept-Language': 'de,pl;q=0.5' }, 'en']
    ] as const) {
      const lost = await comeBack('google', { code: 'code', state }, '').set(headers)
      expect(lost.headers.location).toBe(signInPage('expired', lang))
    }
    expect(providers.calls).toEqual([])
    expect(await counts()).toEqual(NOTHING)
  })

  it('starts again when an ended session was cleared meanwhile, in another tab', async () => {
    const { cookie } = await addSignedIn(testDb.db, { days: -1 })
    const { state } = await leave('/auth/sign-in/google', cookie)
    const cleared = await send('get', '/account', cookie).expect(401)
    expect(setCookies(cleared).join()).toMatch(/oauth_state=;[^,]*Max-Age=0/)
    const response = await comeBack('google', { code: 'code', state }, '')
    expect(response.headers.location).toBe(signInPage('expired', 'en'))
  })

  describe('after the time limit, when the person was told that it failed', () => {
    /** Comes back within `limitMs`, or is told that it failed. */
    async function comeBackLate(limitMs: number, cookie: string, link = false) {
      const config = { ...authConfig, google, github }
      const auth = createAuth(config, testDb.db)
      const slow = new AuthService({ state: 'on', config }, auth, null, limitMs)
      const { value, cookies } = link
        ? await slow.startLinking({ cookie }, 'github', 'pl')
        : await slow.startSignIn('github', 'pl')
      const state = new URL(value).searchParams.get('state')
      const headers = { cookie: [cookie, cookies[0]!.split(';')[0]].join('; ') }
      const { value: end } = await slow.finishAtProvider('github', { code: 'x', state }, headers)
      expect(end).toMatchObject({ location: signInPage('failed', 'en'), signedIn: false })
    }
    const lateWork = () => new Promise((resolve) => setTimeout(resolve, 500))

    it('removes no pending registration for a provider that answers then', async () => {
      const waiting = await addPending('jan@example.com')
      providers.github(JAN_GITHUB)
      let answer = () => {}
      const silent = new Promise<void>((resolve) => (answer = resolve))
      providers.reply('api.github.com/user/emails', async () => {
        await silent
        return Response.json([{ email: 'jan@example.com', verified: true, primary: true }])
      })
      await comeBackLate(50, '')
      answer()
      await lateWork()
      expect(await testDb.db.select({ id: users.id }).from(users)).toEqual([{ id: waiting }])
    })

    it.each([
      ['a new account', 'new@example.com'],
      ['a sign-in to an account', 'jan@example.com'],
      ['a link', 'jan@example.com']
    ])('writes nothing more when the database was slow: %s', async (what, email) => {
      const { id, cookie } = await addSignedIn(testDb.db)
      if (what === 'a new account') await addPending(email)
      if (what === 'a sign-in to an account') await addMethod(id, 'github', JAN_GITHUB.id)
      const written = () =>
        Promise.all([
          testDb.db.$count(users, eq(users.emailVerified, true)),
          testDb.db.$count(authAccounts, eq(authAccounts.providerId, 'github')),
          testDb.db.$count(sessions)
        ])
      const before = await written()
      providers.github({ ...JAN_GITHUB, email })
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      let lock: Promise<void> | undefined
      await new Promise<void>((locked) => {
        lock = testDb.db.transaction(async (tx) => {
          await tx.select().from(users).where(eq(users.email, email)).for('update')
          locked()
          await held
        })
      })
      await comeBackLate(300, cookie, what === 'a link')
      release()
      await lock
      await lateWork()
      expect(await written()).toEqual(before)
    })
  })

  it('never shows a text from the address', async () => {
    const { browser, state } = await leave('/auth/sign-in/google')
    const query = { error: 'Call 555-1234', error_description: 'Your account is blocked', state }
    const response = await comeBack('google', query, browser)
    expect(response.headers.location).toBe(signInPage('failed'))
    const bare = await comeBack('google', { error: 'constructor', state: ['a', 'b'] }, '')
    expect(bare.headers.location).toBe(signInPage('expired', 'en'))
  })

  it.each([
    ['no token', 'oauth2.googleapis.com/token', () => Response.json({}, { status: 500 })],
    ['no answer', 'oauth2.googleapis.com/token', () => Promise.reject(new TypeError('failed'))]
  ])('says that it failed when Google gives %s', async (_case, address, reply) => {
    providers.reply(address, reply)
    expect((await signIn('google')).headers.location).toBe(signInPage('failed'))
    expect(await counts()).toEqual(NOTHING)
  })

  it('says that it failed, in the right language, when GitHub does not say who it is', async () => {
    providers.github(JAN_GITHUB)
    providers.reply('api.github.com/user', () => Promise.reject(new TypeError('failed')))
    const response = await signIn('github', { lang: 'en' })
    expect(response.headers.location).toBe(signInPage('failed', 'en'))
    expect(await counts()).toEqual(NOTHING)
  })

  it('does not join an account with the same address by itself', async () => {
    const jan = await addSignedIn(testDb.db)
    await addMethod(jan.id, 'credential')
    providers.google(JAN)
    const response = await signIn('google')
    expect(response.headers.location).toBe(signInPage('email_taken'))
    expect(kept(response)).toBe('')
    expect(await counts()).toEqual({ users: 1, methods: 1, sessions: 1 })
    expect(await testDb.db.$count(userAvatars)).toBe(0)
  })
})

async function addMethod(userId: string, providerId: string, accountId = userId) {
  const times = { createdAt: new Date(), updatedAt: new Date() }
  await testDb.db
    .insert(authAccounts)
    .values({ id: randomUUID(), userId, providerId, accountId, ...times })
}

/** A registration with a password whose address nobody has confirmed yet. */
async function addPending(email: string): Promise<string> {
  const id = randomUUID()
  const times = { createdAt: new Date(), updatedAt: new Date() }
  await testDb.db.insert(users).values({ id, name: 'Someone', email, ...times })
  await addMethod(id, 'credential')
  return id
}

describe('a registration that waits for the same address to be confirmed', () => {
  it('goes when the owner of the address signs in with Google, password and all', async () => {
    await addPending('jan@example.com')
    const other = await addPending('ola@example.com')
    providers.google(JAN)
    const cookie = kept(await signIn('google'))
    expect(await methodsOf(cookie)).toEqual(['google'])
    const people = await testDb.db.select({ id: users.id, name: users.name }).from(users)
    expect(people).toHaveLength(2)
    expect(people).toContainEqual({ id: other, name: 'Someone' })
  })
})

/** A server that never answers, as `fetch` with a time limit sees it. */
const until = (signal: RequestInit['signal']) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => reject(new Error('Aborted')))
  })

describe('the photo', () => {
  it.each([
    ['is not there', () => new Response('', { status: 404 })],
    ['cannot be loaded', () => Promise.reject(new TypeError('failed'))],
    ['is a page', () => new Response('<html>', { headers: { 'Content-Type': 'image/png' } })],
    ['is too big', () => new Response(Buffer.concat([PNG, Buffer.alloc(100_000)]))],
    ['is somewhere else', () => Response.redirect('https://evil.example/a.png')],
    ['never comes', ({ signal }: RequestInit) => until(signal)]
  ])('does not stop a sign-in when it %s', async (_case, reply) => {
    providers.google(JAN)
    providers.reply('lh3.googleusercontent.com', reply)
    const response = await signIn('google')
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/`)
    const account = await send('get', '/account', kept(response)).expect(200)
    expect(account.body).toMatchObject({ image: null })
    await send('get', '/account/avatar', kept(response)).expect(404)
  })

  it.each([
    'http://lh3.googleusercontent.com/a/abc',
    'https://lh3.googleusercontent.com.evil.example/a',
    'https://lh3.googleusercontent.com:8443/a',
    'https://127.0.0.1/a',
    'not an address'
  ])('is never asked for at %s', async (picture) => {
    providers.google({ ...JAN, picture })
    const response = await signIn('google')
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/`)
    expect(providers.calls).toEqual(['https://oauth2.googleapis.com/token'])
  })

  it('is copied again at the next sign-in', async () => {
    providers.google(JAN)
    await signIn('google')
    providers.reply('lh3.googleusercontent.com', () => new Response(JPEG))
    const cookie = kept(await signIn('google'))
    const avatar = await send('get', '/account/avatar', cookie).expect(200)
    expect(avatar.headers['content-type']).toBe('image/jpeg')
  })

  it('is not kept for a provider removed while it was on its way', async () => {
    const { id } = await addSignedIn(testDb.db)
    await addMethod(id, 'github')
    await new AvatarStore(testDb.db).refresh({ userId: id, provider: 'google', url: PICTURE })
    expect(providers.calls).toHaveLength(1)
    expect(await testDb.db.$count(userAvatars)).toBe(0)
  })

  it('stays the one of the first provider when copies from both come at once', async () => {
    const { id } = await addSignedIn(testDb.db)
    await addMethod(id, 'google')
    await addMethod(id, 'github')
    const avatars = new AvatarStore(testDb.db)
    let arrive = () => {}
    const waiting = new Promise<void>((resolve) => (arrive = resolve))
    const asked = new Promise<void>((resolve) => {
      providers.reply('avatars.githubusercontent.com', async () => {
        resolve()
        await waiting
        return new Response(JPEG)
      })
    })
    const late = avatars.refresh({ userId: id, provider: 'github', url: GITHUB_PICTURE })
    await asked
    await avatars.refresh({ userId: id, provider: 'google', url: PICTURE })
    arrive()
    await late
    expect(await avatars.read(id)).toEqual({ type: 'image/png', content: PNG })
  })

  it('is for its owner only, in the export too', async () => {
    providers.google(JAN)
    const cookie = kept(await signIn('google'))
    const ola = await addSignedIn(testDb.db, { email: 'ola@example.com' })
    await send('get', '/account/avatar').expect(401)
    await send('get', '/account/avatar', ola.cookie).expect(404)
    const file = await send('get', '/account/export', cookie).expect(200)
    const photo = `data:image/png;base64,${PNG.toString('base64')}`
    expect(accountExportSchema.parse(file.body).photo).toBe(photo)
  })
})

describe('linking a second provider', () => {
  it('needs a person signed in a moment ago, from our own page', async () => {
    const path = '/account/sign-in-methods/github'
    await send('post', path).send({ lang: 'pl' }).expect(401)
    const { id: accountId, cookie } = await addSignedIn(testDb.db, { minutesAgo: 11 })
    const response = await send('post', path, cookie).send({ lang: 'pl', accountId }).expect(403)
    expect(errorOf(response)).toBe('session_not_fresh')
    await send('delete', path, cookie).expect(403)
    await send('post', path, cookie).set('Origin', 'https://evil.example').expect(403)
  })

  it('adds the way to sign in and leaves the session, the name and the photo', async () => {
    providers.google(JAN)
    const cookie = kept(await signIn('google'))
    providers.github({ ...JAN_GITHUB, name: 'Other Name' })
    const response = await link('github', cookie)
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/?linked=github`)
    expect(kept(response)).toBe('')
    expect(await methodsOf(cookie)).toEqual(['google', 'github'])
    expect((await send('get', '/account/avatar', cookie).expect(200)).body).toEqual(PNG)

    const again = kept(await signIn('github'))
    const account = await send('get', '/account', again).expect(200)
    expect(account.body).toMatchObject({ name: 'Jan Kowalski' })
    expect((await send('get', '/account/avatar', again).expect(200)).body).toEqual(PNG)
    expect(await testDb.db.$count(users)).toBe(1)
  })

  it('brings a photo to an account without one', async () => {
    const { id, cookie } = await addSignedIn(testDb.db)
    await addMethod(id, 'credential')
    providers.github(JAN_GITHUB)
    await link('github', cookie)
    expect((await send('get', '/account/avatar', cookie).expect(200)).body).toEqual(JPEG)
  })

  it.each([
    ['another address', { email: 'other@example.com' }, 'email_mismatch'],
    ['an unconfirmed address', { verified: false }, 'email_not_verified']
  ])('refuses %s and says why', async (_case, change, error) => {
    const { cookie } = await addSignedIn(testDb.db)
    providers.github({ ...JAN_GITHUB, ...change })
    const response = await link('github', cookie)
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/?error=${error}`)
    expect(await methodsOf(cookie)).toEqual([])
  })

  it('refuses one that belongs to another account', async () => {
    const ola = await addSignedIn(testDb.db, { email: 'ola@example.com' })
    await addMethod(ola.id, 'github', '7')
    const { cookie } = await addSignedIn(testDb.db)
    providers.github(JAN_GITHUB)
    const response = await link('github', cookie)
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/?error=already_linked`)
  })

  it('does nothing once the session that started it has ended', async () => {
    const { cookie } = await addSignedIn(testDb.db)
    providers.github(JAN_GITHUB)
    const { browser, state } = await leaveToLink('github', cookie)
    await send('post', '/auth/sign-out', cookie).expect(204)
    const response = await comeBack('github', { code: 'code', state }, browser)
    expect(response.headers.location).toBe(`${ORIGIN}/pl/account/?error=failed`)
    expect(await testDb.db.$count(authAccounts)).toBe(0)
  })
})

describe('a page of another account than the one signed in', () => {
  it('adds and removes no way to sign in', async () => {
    const { id, cookie } = await addSignedIn(testDb.db)
    await addMethod(id, 'google')
    await addMethod(id, 'github')
    const path = '/account/sign-in-methods/github'
    const accountId = 'someone'
    const added = await send('post', path, cookie).send({ lang: 'pl', accountId }).expect(409)
    expect(errorOf(added)).toBe('account_mismatch')
    expect(setCookies(added)).toEqual([])
    const removed = await send('delete', path, cookie).query({ accountId }).expect(409)
    expect(errorOf(removed)).toBe('account_mismatch')
    await send('post', path, cookie).send({ lang: 'pl' }).expect(400)
    await send('delete', path, cookie).expect(400)
    expect(await testDb.db.$count(authAccounts)).toBe(2)
  })
})

describe('removing a way to sign in', () => {
  const remove = (provider: string, cookie: string, accountId: string) =>
    send('delete', `/account/sign-in-methods/${provider}`, cookie).query({ accountId })

  it('takes its photo along, and succeeds for one that is not there', async () => {
    providers.google(JAN)
    const cookie = kept(await signIn('google'))
    providers.github(JAN_GITHUB)
    await link('github', cookie)
    const id = await shown(cookie)
    await remove('google', cookie, id).expect(204)
    await remove('google', cookie, id).expect(204)
    expect(await methodsOf(cookie)).toEqual(['github'])
    await send('get', '/account/avatar', cookie).expect(404)
    const [row] = await testDb.db.select().from(users).where(eq(users.email, 'jan@example.com'))
    expect(row?.image).toBeNull()
    // The next sign-in brings the photo of the provider that is left.
    const next = kept(await signIn('github'))
    expect((await send('get', '/account/avatar', next).expect(200)).body).toEqual(JPEG)
  })

  it('counts only the ways that work now', async () => {
    const { id } = await addSignedIn(testDb.db)
    await addMethod(id, 'google')
    await addMethod(id, 'github')
    const store = new AccountStore(
      testDb.db,
      new AvatarStore(testDb.db),
      new MailLimits(testDb.db, 'x')
    )
    const noGitHub = { password: false, google: true, github: false }
    const attempt = store.removeProvider(id, 'google', noGitHub)
    await expect(attempt).rejects.toThrow(LastSignInMethodError)
    await store.removeProvider(id, 'github', noGitHub)
    expect(await testDb.db.$count(authAccounts)).toBe(1)
  })

  it('never removes the last one, also when both go at once', async () => {
    for (let round = 0; round < 5; round++) {
      const email = `jan${round}@example.com`
      const { id, cookie } = await addSignedIn(testDb.db, { email })
      await addMethod(id, 'google')
      await addMethod(id, 'github')
      const answers = await Promise.all([
        remove('google', cookie, id),
        remove('github', cookie, id)
      ])
      expect(answers.map(({ status }) => status).sort()).toEqual([204, 409])
      expect(errorOf(answers.find(({ status }) => status === 409)!)).toBe('last_sign_in_method')
      expect(await methodsOf(cookie)).toHaveLength(1)
    }
  })
})
