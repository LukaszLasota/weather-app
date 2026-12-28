import type { INestApplication } from '@nestjs/common'
import {
  accountOptionsSchema,
  accountSchema,
  apiErrorSchema,
  signInMethodsSchema
} from '@weatherhub/shared'
import { createEmailVerificationToken } from 'better-auth/api'
import { hashPassword } from 'better-auth/crypto'
import { eq } from 'drizzle-orm'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ORIGIN,
  addSignedIn,
  authConfig,
  mail as mailConfig,
  setCookies,
  startAccountApp
} from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { stubProviders } from '../../test/providers.js'
import { accountMails, authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import type { Mail } from './mail-sender.js'
import { isOutdated } from './password-hashing.js'
import { PasswordService } from './password.service.js'

const google = { clientId: 'google-id', clientSecret: 'google-secret' }
const JAN = 'jan@example.com'
const PASSWORD = 'kawa z mlekiem'
const OTHER = 'herbata z cytryną'
const LEAKED = 'mleko z miodem'

let testDb: TestDb
let app: INestApplication<App>
let providers: ReturnType<typeof stubProviders>
let mails: Mail[] = []
let mailFails = false
/** An address of its own for each test, so they do not share the limits. */
let visitor = 0
beforeAll(async () => {
  testDb = await openTestDb()
  const config = { ...authConfig, google, mail: mailConfig }
  const send = (mail: Mail) => {
    if (mailFails) return Promise.reject(new Error('No mail today'))
    mails.push(mail)
    return Promise.resolve()
  }
  app = await startAccountApp(testDatabaseUrl(), { state: 'on', config }, send, (password) =>
    Promise.resolve(password === LEAKED)
  )
  providers = stubProviders()
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await app.close()
  await testDb.close()
})
beforeEach(async () => {
  visitor++
  mails = []
  mailFails = false
  providers.reset()
  limits().failures.forget(JAN)
  await clearTables(testDb.db, 'users', 'auth_verifications', 'account_mails')
})

afterEach(() => {
  vi.restoreAllMocks()
})

const limits = () => app.get(PasswordService)['limits']
/** The limits count in minutes of the clock: a new one must not begin during a test. */
const holdTheClock = () => vi.spyOn(Date, 'now').mockReturnValue(Date.now())
const from = (path: string, cookie = '', forwarded = `203.0.113.${visitor}`) => {
  const headers = { 'X-Forwarded-For': forwarded, Origin: ORIGIN, Cookie: cookie }
  const agent = request(app.getHttpServer())
  return {
    get: () => agent.get(`/api${path}`).set(headers),
    post: (body: object) => agent.post(`/api${path}`).set(headers).send(body)
  }
}
const post = (action: string, body: object, cookie?: string) =>
  from(`/auth/password/${action}`, cookie).post(body)

const signUp = (password = PASSWORD, email = JAN, lang = 'pl') =>
  post('sign-up', { lang, name: 'Jan Kowalski', email, password })
const signIn = (password = PASSWORD, cookie?: string) =>
  post('sign-in', { email: JAN, password }, cookie)
const confirm = (token: string, password = PASSWORD) => post('confirm', { token, password })
const forgot = (email = JAN) => post('forgot', { lang: 'pl', email })
const reset = (token: string, password = OTHER) => post('reset', { lang: 'pl', token, password })

const errorOf = (response: { body: unknown }) => apiErrorSchema.parse(response.body).error
const cookieOf = (response: { headers: Record<string, unknown> }) =>
  setCookies(response)
    .map((cookie) => cookie.split(';')[0])
    .join('; ')
/** The token in the link of a mail, the last one unless told otherwise. */
const tokenIn = (mail = mails.at(-1)) => {
  const token = /#token=(\S+)/.exec(mail?.text ?? '')?.[1]
  if (!token) throw new Error('No link in the mail')
  return decodeURIComponent(token)
}
/** An account ready to use; returns the cookie of its session. */
async function open(password = PASSWORD, email = JAN): Promise<string> {
  await signUp(password, email).expect(204)
  const cookie = cookieOf(await confirm(tokenIn(), password).expect(204))
  mails = []
  return cookie
}
/** After a mail counted a moment ago has been sent, or refused. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100))
const sessionCount = () => testDb.db.$count(sessions)
const optionsNow = async () =>
  accountOptionsSchema.parse((await from('/account/options').get().expect(200)).body)

describe('signing up', () => {
  it('opens an account once its address is confirmed, with the password', async () => {
    await signUp(PASSWORD, 'Jan@Example.com').expect(204)
    expect(mails).toHaveLength(1)
    expect(mails[0]).toMatchObject({ to: JAN, subject: 'Potwierdź adres e-mail w WeatherHub' })
    expect(await sessionCount()).toBe(0)

    const response = await confirm(tokenIn()).expect(204)
    expect(response.headers['cache-control']).toBe('no-store')
    const account = await from('/account', cookieOf(response)).get().expect(200)
    expect(account.body).toMatchObject({ name: 'Jan Kowalski', email: JAN, image: null })
    const methods = await from('/account/sign-in-methods', cookieOf(response)).get().expect(200)
    expect(signInMethodsSchema.parse(methods.body).methods).toMatchObject([{ method: 'password' }])
  })

  it('writes in the language of the page, and nothing from the form', async () => {
    await signUp(PASSWORD, JAN, 'en').expect(204)
    expect(mails[0]?.subject).toBe('Confirm your e-mail address for WeatherHub')
    expect(mails[0]?.text).toContain(`${ORIGIN}/en/account/confirm/#token=`)
    expect(JSON.stringify(mails[0])).not.toContain('Kowalski')
  })

  it('answers the same for an address with an account, and tells its owner', async () => {
    await open()
    const [before] = await testDb.db.select().from(authAccounts)
    const taken = await signUp(OTHER).expect(204)
    const free = await signUp(OTHER, 'ola@example.com').expect(204)
    expect(taken.body).toEqual(free.body)
    expect(mails.map(({ to, subject }) => [to, subject])).toEqual([
      [JAN, 'Masz już konto w WeatherHub'],
      ['ola@example.com', 'Potwierdź adres e-mail w WeatherHub']
    ])
    const [row] = await testDb.db
      .select({ password: authAccounts.password })
      .from(authAccounts)
      .innerJoin(users, eq(users.id, authAccounts.userId))
      .where(eq(users.email, JAN))
    expect(row?.password).toBe(before?.password)
  })

  it.each([
    ['a short password', { password: 'x'.repeat(9) }],
    ['a huge password', { password: 'x'.repeat(129) }],
    ['a wrong address', { email: 'jan' }],
    ['two addresses', { email: 'jan@example.com, ola@example.com' }],
    ['an option for the mail program', { email: '-bs@example.com' }],
    ['no name', { name: '  ' }],
    ['no language', { lang: 'de' }]
  ])('refuses %s', async (_, wrong) => {
    const body = { lang: 'pl', name: 'Jan', email: JAN, password: PASSWORD, ...wrong }
    await post('sign-up', body).expect(400)
    expect(await testDb.db.$count(users)).toBe(0)
  })

  it('leaves one account when two sign-ups with an address come at once', async () => {
    const answers = await Promise.all([signUp(), signUp(), signUp()])
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204])
    expect(await testDb.db.$count(users)).toBe(1)
    const tried = await Promise.all(mails.map((mail) => confirm(tokenIn(mail))))
    expect(tried.map(({ status }) => status).sort()).toEqual([204, 400, 400])
  })

  it('takes five an hour from one client', async () => {
    for (let i = 0; i < 5; i++) await signUp(PASSWORD, `p${i}@example.com`).expect(204)
    const response = await signUp(PASSWORD, 'p6@example.com').expect(429)
    expect(errorOf(response)).toBe('too_many_attempts')
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
  })
})

it('answers 503, not 500, when a password cannot be hashed', async () => {
  const context = await app.get(PasswordService)['auth']!.$context
  const broken = new Error('Memory limit exceeded')
  const hash = vi.spyOn(context.password, 'hash').mockRejectedValue(broken)
  const verify = vi.spyOn(context.password, 'verify').mockRejectedValue(broken)
  try {
    expect(errorOf(await signUp().expect(503))).toBe('accounts_unavailable')
    expect(errorOf(await signIn().expect(503))).toBe('accounts_unavailable')
  } finally {
    hash.mockRestore()
    verify.mockRestore()
  }
  expect(await testDb.db.$count(users)).toBe(0)
})

it('hashes two passwords at once, and lets 24 wait', { timeout: 30_000 }, async () => {
  const { password } = await app.get(PasswordService)['auth']!.$context
  const hashed = await Promise.allSettled(Array.from({ length: 27 }, () => password.hash(PASSWORD)))
  const refused = hashed.filter(({ status }) => status === 'rejected')
  expect(refused).toMatchObject([{ reason: { code: 'busy' } }])
})

it('leaves no session behind when a sign-in is cut short', async () => {
  await open()
  const before = await sessionCount()
  const { password } = await app.get(PasswordService)['auth']!.$context
  const another = await password.hash(PASSWORD)
  // The hash is made anew by another sign-in, and then there is no room to check it.
  const verify = vi
    .spyOn(password, 'verify')
    .mockImplementationOnce(async () => {
      await testDb.db.update(authAccounts).set({ password: another })
      return true
    })
    .mockRejectedValueOnce(new Error('busy'))
  try {
    expect(errorOf(await signIn().expect(503))).toBe('accounts_unavailable')
    expect(verify).toHaveBeenCalledTimes(2)
  } finally {
    verify.mockRestore()
  }
  expect(await sessionCount()).toBe(before)
})

it(
  'answers no sooner for an address with an account, or without one',
  { timeout: 30_000 },
  async () => {
    await open()
    // Checked with other settings than an address without an account.
    await testDb.db.update(authAccounts).set({ password: await hashPassword(PASSWORD) })
    const service = app.get(PasswordService)
    const evenMs = 600
    Object.assign(service, { evenMs })
    try {
      for (const ask of [signUp, forgot])
        for (const email of [JAN, 'nobody@example.com']) {
          const start = performance.now()
          await (ask === signUp ? signUp(PASSWORD, email) : forgot(email)).expect(204)
          expect(performance.now() - start).toBeGreaterThanOrEqual(evenMs - 5)
        }
      for (const email of [JAN, 'nobody@example.com']) {
        const start = performance.now()
        await post('sign-in', { email, password: OTHER }).expect(403)
        expect(performance.now() - start).toBeGreaterThanOrEqual(evenMs - 5)
      }
    } finally {
      Object.assign(service, { evenMs: 0 })
    }
  }
)

describe('an easy password', () => {
  it('is refused when signing up, before anything counts or is written', async () => {
    for (let n = 0; n < 6; n++)
      expect(errorOf(await signUp('1234567890').expect(400))).toBe('weak_password')
    expect(errorOf(await signUp('jan kowalski').expect(400))).toBe('weak_password')
    expect(mails).toEqual([])
    expect(await testDb.db.$count(users)).toBe(0)
    await signUp().expect(204)
  })

  it('is refused for a new one, whose link goes on working', async () => {
    await open()
    await forgot().expect(204)
    const token = tokenIn()
    for (const easy of ['1234567890', 'kowalski2026'])
      expect(errorOf(await reset(token, easy).expect(400))).toBe('weak_password')
    await signIn().expect(204)
    await reset(token).expect(204)
    // Of a link that no longer works nothing else is said, used or too old.
    await forgot().expect(204)
    const late = tokenIn()
    expect(late).not.toBe(token)
    await testDb.db.update(authVerifications).set({ expiresAt: new Date(Date.now() - 1000) })
    expect(errorOf(await reset(late, '1234567890').expect(400))).toBe('invalid_token')
    expect(errorOf(await reset(token, '1234567890').expect(400))).toBe('invalid_token')
  })
})

describe('a password that has leaked', () => {
  it('is refused when signing up, and does not count as a sign-up', async () => {
    for (let n = 0; n < 6; n++)
      expect(errorOf(await signUp(LEAKED).expect(400))).toBe('leaked_password')
    expect(mails).toEqual([])
    expect(await testDb.db.$count(users)).toBe(0)
    await signUp().expect(204)
  })

  it('is asked about ten times a minute for one client', async () => {
    holdTheClock()
    for (let n = 0; n < 10; n++)
      expect(errorOf(await signUp(LEAKED).expect(400))).toBe('leaked_password')
    expect(errorOf(await signUp(LEAKED).expect(429))).toBe('too_many_attempts')
    expect(errorOf(await signUp().expect(429))).toBe('too_many_attempts')
  })

  it('is refused for a new one, whose link goes on working', async () => {
    await open()
    await forgot().expect(204)
    const token = tokenIn()
    expect(errorOf(await reset(token, LEAKED).expect(400))).toBe('leaked_password')
    await reset(token).expect(204)
  })
})

describe('a form filled in by a program', () => {
  it('gets the usual answer, and nothing happens', async () => {
    const website = 'https://spam.example'
    const form = { lang: 'pl', name: 'Jan', email: JAN, password: PASSWORD }
    // More than the limit of sign-ups allows: these do not count.
    for (let n = 0; n < 6; n++) await post('sign-up', { ...form, website }).expect(204)
    expect(await testDb.db.$count(users)).toBe(0)
    expect(mails).toEqual([])

    await post('sign-up', { ...form, website: '' }).expect(204)
    await vi.waitFor(() => expect(mails).toHaveLength(1))
  })

  it('gets no link for a new password', async () => {
    await open()
    const before = mails.length
    await post('forgot', { lang: 'pl', email: JAN, website: 'x' }).expect(204)
    await forgot().expect(204)
    await vi.waitFor(() => expect(mails).toHaveLength(before + 1))
  })
})

describe('a hash from before', () => {
  const stored = async () =>
    (await testDb.db.select({ hash: authAccounts.password }).from(authAccounts))[0]?.hash ?? ''
  const age = async (password = PASSWORD) => {
    const hash = await hashPassword(password)
    await testDb.db.update(authAccounts).set({ password: hash })
    return hash
  }

  it('lets its owner in, and is made anew then', async () => {
    await open()
    const before = await age()
    await signIn(OTHER).expect(403)
    expect(await stored()).toBe(before)
    await signIn().expect(204)
    const now = await stored()
    expect(isOutdated(now)).toBe(false)
    await signIn().expect(204)
    expect(await stored()).toBe(now)
  })

  it('lets in two browsers that sign in at once', async () => {
    await open()
    await age()
    const answers = await Promise.all([signIn(), signIn(), signIn()])
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204])
    expect(await sessionCount()).toBe(4)
  })
})

describe('confirming the address', () => {
  it('needs the password chosen when signing up', async () => {
    await signUp().expect(204)
    expect(errorOf(await confirm(tokenIn(), OTHER).expect(403))).toBe('wrong_credentials')
    expect(await testDb.db.select({ done: users.emailVerified }).from(users)).toEqual([
      { done: false }
    ])
    expect(await sessionCount()).toBe(0)
    await confirm(tokenIn()).expect(204)
  })

  it('works once, and only with a link of ours that has not run out', async () => {
    await signUp().expect(204)
    const [person] = await testDb.db.select().from(users)
    const link = (secret: string, seconds: number, userId = person!.id) =>
      createEmailVerificationToken(secret, JAN, undefined, seconds, { userId })
    const links = [
      'nonsense',
      await link(authConfig.secret, -1),
      await link('x'.repeat(40), 60),
      await link(authConfig.secret, 60, 'someone-else')
    ]
    for (const token of links)
      expect(errorOf(await confirm(token).expect(400))).toBe('invalid_token')
    await confirm(tokenIn()).expect(204)
    expect(errorOf(await confirm(tokenIn()).expect(400))).toBe('invalid_token')
    expect(await sessionCount()).toBe(1)
  })

  it('is needed before signing in, whose answer says nothing of it', async () => {
    await signUp().expect(204)
    const wrong = await signIn(OTHER).expect(403)
    const right = await signIn().expect(403)
    expect(right.body).toEqual(wrong.body)
    // Nor does the number of tries left tell: both count as wrong ones.
    for (let i = 0; i < 98; i++) limits().failures.take(JAN)
    expect(() => limits().failures.take(JAN)).toThrow()
    limits().failures.forget(JAN)
    // Nor a mail that goes out: it would count in a limit that others can feel.
    expect(await testDb.db.$count(accountMails)).toBe(1)
    expect(await sessionCount()).toBe(0)
    await confirm(tokenIn()).expect(204)
  })
})

describe('a stranger who signs up with the address of someone else', () => {
  const STRANGER = 'haslo obcego'

  it('is replaced by the owner who signs up later', async () => {
    await signUp(STRANGER).expect(204)
    const first = tokenIn()
    await signUp().expect(204)
    expect(errorOf(await confirm(first, STRANGER).expect(400))).toBe('invalid_token')
    await confirm(tokenIn()).expect(204)
    expect(errorOf(await signIn(STRANGER).expect(403))).toBe('wrong_credentials')
  })

  it('gets nothing by coming between the sign-up and the confirmation', async () => {
    await signUp().expect(204)
    const own = tokenIn()
    await signUp(STRANGER).expect(204)
    // The owner opens either mail and types the password they know.
    expect(errorOf(await confirm(own).expect(400))).toBe('invalid_token')
    expect(errorOf(await confirm(tokenIn()).expect(403))).toBe('wrong_credentials')
    expect(await sessionCount()).toBe(0)
    // The way out: a new password confirms the address too.
    await forgot().expect(204)
    await reset(tokenIn(), PASSWORD).expect(204)
    await signIn().expect(204)
    expect(errorOf(await signIn(STRANGER).expect(403))).toBe('wrong_credentials')
  })

  it('cannot tell by it whether the address has an account', async () => {
    await open(PASSWORD, 'ola@example.com')
    const answers = []
    for (const email of [JAN, 'ola@example.com']) {
      await signUp(STRANGER, email).expect(204)
      const answer = await post('sign-in', { email, password: STRANGER })
      answers.push([answer.status, errorOf(answer)])
    }
    expect(answers[0]).toEqual(answers[1])
  })

  it('gets no confirmed account by replacing the one being confirmed', async () => {
    await signUp().expect(204)
    const own = tokenIn()
    const context = await app.get(PasswordService)['auth']!.$context
    const { verify } = context.password
    // Right after the password of the owner was found to be the right one.
    const slow = vi.spyOn(context.password, 'verify').mockImplementationOnce(async (data) => {
      const right = await verify(data)
      await signUp(STRANGER).expect(204)
      return right
    })
    try {
      expect(errorOf(await confirm(own).expect(400))).toBe('invalid_token')
    } finally {
      slow.mockRestore()
    }
    const done = await testDb.db.select({ done: users.emailVerified }).from(users)
    expect(done).toEqual([{ done: false }])
    expect(await sessionCount()).toBe(0)
  })

  it('changes nothing in an account that is confirmed', async () => {
    const cookie = await open()
    await signUp(STRANGER).expect(204)
    expect(errorOf(await signIn(STRANGER).expect(403))).toBe('wrong_credentials')
    await from('/account', cookie).get().expect(200)
  })

  it('goes when the owner signs in with Google', async () => {
    await signUp(STRANGER).expect(204)
    providers.google({ id: '107', email: JAN })
    const start = await from('/auth/sign-in/google').post({ lang: 'pl' }).expect(200)
    const state = new URL((start.body as { url: string }).url).searchParams.get('state')!
    const back = `/auth/callback/google?${new URLSearchParams({ code: 'x', state }).toString()}`
    await from(back, cookieOf(start)).get().expect(302)
    expect(errorOf(await confirm(tokenIn(), STRANGER).expect(400))).toBe('invalid_token')
    expect(errorOf(await signIn(STRANGER).expect(403))).toBe('wrong_credentials')
    expect(await testDb.db.$count(users)).toBe(1)
  })

  it('does not push out a sign-up that waits when the address got too many mails', async () => {
    for (let i = 0; i < 3; i++) await signUp().expect(204)
    await signUp(STRANGER).expect(204)
    expect(mails).toHaveLength(3)
    await confirm(tokenIn()).expect(204)
  })
})

describe('signing in', () => {
  it('keeps the browser and the system by name, and nothing else of the client', async () => {
    const windows =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
    await signUp().expect(204)
    await confirm(tokenIn()).set('User-Agent', windows).expect(204)
    const edge = `${windows} Edg/143.0.0.0`
    await signIn().set('User-Agent', edge).expect(204)
    const rows = await testDb.db.select().from(sessions)
    expect(rows.map(({ device }) => device).sort()).toEqual(['Chrome, Windows', 'Edge, Windows'])
    expect(JSON.stringify(rows)).not.toMatch(/Mozilla|Chrome\/|143\.0|203\.0\.113/)
  })

  it('ends the session this browser had before', async () => {
    const before = await open()
    const after = cookieOf(await signIn(PASSWORD, before).expect(204))
    await from('/account', before).get().expect(401)
    await from('/account', after).get().expect(200)
  })

  it('does not say whether the address or the password is wrong', async () => {
    await open()
    const wrong = await signIn(OTHER).expect(403)
    const body = { email: 'nobody@example.com', password: OTHER }
    const unknown = await post('sign-in', body).expect(403)
    expect(unknown.body).toEqual(wrong.body)
    await addSignedIn(testDb.db, { email: 'google@example.com' })
    const google = await post('sign-in', { ...body, email: 'google@example.com' }).expect(403)
    expect(google.body).toEqual(wrong.body)
  })

  it('takes five passwords a minute from one client, whatever address it claims', async () => {
    holdTheClock()
    const tryFrom = (forwarded: string) =>
      from('/auth/password/sign-in', '', forwarded).post({
        email: 'nobody@example.com',
        password: OTHER
      })
    for (let i = 0; i < 5; i++) await tryFrom(`198.51.100.${i}, 192.0.2.7`).expect(403)
    const response = await tryFrom('198.51.100.9, 192.0.2.7').expect(429)
    expect(errorOf(response)).toBe('too_many_attempts')
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
    await tryFrom('192.0.2.8').expect(403)
  })

  it('stops guessing from many clients, and a new password opens it again', async () => {
    await open()
    for (let i = 0; i < 99; i++) limits().failures.take(JAN)
    // The right password takes nothing from the limit.
    await signIn().expect(204)
    await signIn(OTHER).expect(403)
    expect(errorOf(await signIn().expect(429))).toBe('too_many_attempts')
    await forgot().expect(204)
    await reset(tokenIn()).expect(204)
    await signIn(OTHER).expect(204)
  })
})

describe('a new password', () => {
  it('replaces the old one, signs out every device, and works once', async () => {
    const cookie = await open()
    await forgot().expect(204)
    const first = tokenIn()
    await forgot().expect(204)
    expect(mails).toHaveLength(2)
    expect(mails[0]).toMatchObject({ to: JAN, subject: 'Nowe hasło do WeatherHub' })
    expect(mails[0]?.text).toContain(`${ORIGIN}/pl/account/new-password/#token=`)
    // A copy of the database opens nobody's account.
    const kept = JSON.stringify(await testDb.db.select().from(authVerifications))
    expect(kept).not.toContain(first)

    const link = tokenIn()
    const response = await reset(link).expect(204)
    expect(setCookies(response)).toEqual([])
    // The owner hears of it, also when it was someone else.
    expect(mails).toHaveLength(3)
    expect(mails[2]).toMatchObject({ to: JAN, subject: 'W WeatherHub ustawiono nowe hasło' })
    await from('/account', cookie).get().expect(401)
    expect(errorOf(await signIn().expect(403))).toBe('wrong_credentials')
    await signIn(OTHER).expect(204)
    // Neither this link nor the one sent before works any more.
    for (const token of [link, first])
      expect(errorOf(await reset(token, PASSWORD).expect(400))).toBe('invalid_token')
  })

  it('leaves no session to someone who signed in with the old one meanwhile', async () => {
    await open()
    await forgot().expect(204)
    const token = tokenIn()
    const context = await app.get(PasswordService)['auth']!.$context
    const { verify } = context.password
    const slow = vi.spyOn(context.password, 'verify').mockImplementationOnce(async (data) => {
      const right = await verify(data)
      await reset(token).expect(204)
      return right
    })
    try {
      const response = await signIn().expect(403)
      expect(errorOf(response)).toBe('wrong_credentials')
      expect(setCookies(response)).toEqual([])
    } finally {
      slow.mockRestore()
    }
    expect(await sessionCount()).toBe(0)
    await signIn(OTHER).expect(204)
  })

  it('ends also a session written while it was being set', async () => {
    await open()
    await forgot().expect(204)
    const db = app.get(PasswordService)['db']
    const real = db.transaction.bind(db)
    const between = vi
      .spyOn(db, 'transaction')
      .mockImplementationOnce(real)
      .mockImplementationOnce(async (work) => {
        await signIn(OTHER).expect(204)
        expect(await sessionCount()).toBe(1)
        return real(work)
      })
    try {
      await reset(tokenIn()).expect(204)
    } finally {
      between.mockRestore()
    }
    expect(await sessionCount()).toBe(0)
  })

  it('is not reported as set when another sign-up has just taken the place', async () => {
    await signUp().expect(204)
    await forgot().expect(204)
    const token = tokenIn()
    const db = app.get(PasswordService)['db']
    const real = db.transaction.bind(db)
    const between = vi
      .spyOn(db, 'transaction')
      .mockImplementationOnce(real)
      .mockImplementationOnce(async (work) => {
        await signUp('haslo obcego').expect(204)
        return real(work)
      })
    try {
      expect(errorOf(await reset(token).expect(400))).toBe('invalid_token')
    } finally {
      between.mockRestore()
    }
    expect(await testDb.db.$count(users, eq(users.emailVerified, true))).toBe(0)
  })

  it('confirms the address of a sign-up that waits', async () => {
    await signUp().expect(204)
    await forgot().expect(204)
    await reset(tokenIn()).expect(204)
    const cookie = cookieOf(await signIn(OTHER).expect(204))
    // Whoever typed the name may be someone else, so it is not kept.
    const account = await from('/account', cookie).get().expect(200)
    expect(accountSchema.parse(account.body).name).toBe('jan')
  })

  it('can still open a waiting account when the confirmation could not be written', async () => {
    await signUp().expect(204)
    await forgot().expect(204)
    const token = tokenIn()
    const { db } = testDb
    const real = db.transaction.bind(db)
    // The first one is Better Auth's: the password itself.
    const broken = vi
      .spyOn(app.get(PasswordService)['db'], 'transaction')
      .mockImplementationOnce(real)
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'ECONNRESET' }))
    try {
      expect(errorOf(await reset(token).expect(503))).toBe('accounts_unavailable')
    } finally {
      broken.mockRestore()
    }
    expect(errorOf(await signIn(OTHER).expect(403))).toBe('wrong_credentials')
    await forgot().expect(204)
    await reset(tokenIn()).expect(204)
    await signIn(OTHER).expect(204)
  })

  it('keeps the name of an account that was confirmed before', async () => {
    await open()
    await forgot().expect(204)
    await reset(tokenIn()).expect(204)
    const cookie = cookieOf(await signIn(OTHER).expect(204))
    const account = await from('/account', cookie).get().expect(200)
    expect(accountSchema.parse(account.body).name).toBe('Jan Kowalski')
  })

  it('is also the first one of an account opened with Google', async () => {
    const { id } = await addSignedIn(testDb.db)
    const times = { createdAt: new Date(), updatedAt: new Date() }
    await testDb.db
      .insert(authAccounts)
      .values({ id, userId: id, providerId: 'google', accountId: '107', ...times })
    await forgot().expect(204)
    await reset(tokenIn()).expect(204)
    const cookie = cookieOf(await signIn(OTHER).expect(204))
    const response = await from('/account/sign-in-methods', cookie).get().expect(200)
    const methods = signInMethodsSchema.parse(response.body).methods.map(({ method }) => method)
    expect(methods.sort()).toEqual(['google', 'password'])
  })

  it('is not sent, and not counted, for an address without an account', async () => {
    const response = await forgot('nobody@example.com').expect(204)
    expect(response.body).toEqual({})
    expect(mails).toEqual([])
    expect(await testDb.db.$count(accountMails)).toBe(0)
  })

  it('must be long enough, and needs a link that has not run out', async () => {
    await open()
    await forgot().expect(204)
    await reset(tokenIn(), 'short').expect(400)
    await testDb.db.update(authVerifications).set({ expiresAt: new Date(Date.now() - 1000) })
    expect(errorOf(await reset(tokenIn()).expect(400))).toBe('invalid_token')
    await signIn().expect(204)
  })

  it('is asked for five times an hour by one client', async () => {
    for (let i = 0; i < 5; i++) await forgot(`p${i}@example.com`).expect(204)
    expect(errorOf(await forgot().expect(429))).toBe('too_many_attempts')
  })
})

describe('the mail of everyone', () => {
  const used = (count: number, purpose: 'account' | 'reset') =>
    testDb.db.insert(accountMails).values(
      Array.from({ length: count }, (_, i) => ({
        addressHash: String(i).padStart(64, '0'),
        purpose,
        reservedAt: new Date(Date.now() - 60_000)
      }))
    )

  it('ends for sign-ups first, and says so whatever the address', async () => {
    await open()
    await used(59, 'account')
    for (const email of [JAN, 'ola@example.com']) {
      const response = await signUp(PASSWORD, email).expect(503)
      expect(errorOf(response)).toBe('mail_limited')
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(80_000)
    }
    expect((await optionsNow()).mail).toBe('limited')
    await forgot().expect(204)
    expect(mails).toHaveLength(1)
    await used(39, 'reset')
    for (const email of [JAN, 'nobody@example.com'])
      expect(errorOf(await forgot(email).expect(503))).toBe('mail_limited')
  })
})

it('a mail that does not go out changes no answer, only the options', async () => {
  app.get(PasswordService)['mailer']!['limitedUntil'] = 0
  expect(await optionsNow()).toEqual({ password: true, google: true, github: false, mail: 'ok' })
  mailFails = true
  await signUp().expect(204)
  expect((await optionsNow()).mail).toBe('failing')
  mailFails = false
  await signUp().expect(204)
  expect((await optionsNow()).mail).toBe('ok')
})

it('the options do not change after a mail that only an account gets', async () => {
  await signUp().expect(204)
  mailFails = true
  await forgot().expect(204)
  await settled()
  expect((await optionsNow()).mail).toBe('ok')

  await signUp(PASSWORD, 'ola@example.com').expect(204)
  mailFails = false
  await forgot().expect(204)
  await vi.waitFor(() => expect(mails).toHaveLength(2))
  await settled()
  expect((await optionsNow()).mail).toBe('failing')
  await signUp(PASSWORD, 'ola@example.com').expect(204)
})

it('deleting an account forgets the mails sent to it', async () => {
  const cookie = await open()
  await signUp(PASSWORD, 'ola@example.com').expect(204)
  await forgot().expect(204)
  const hashes = async () =>
    (await testDb.db.select({ hash: accountMails.addressHash }).from(accountMails))
      .map(({ hash }) => hash)
      .sort()
  const before = await hashes()
  expect(new Set(before).size).toBe(2)
  const account = await from('/account', cookie).get().expect(200)
  await request(app.getHttpServer())
    .delete('/api/account')
    .query({ accountId: accountSchema.parse(account.body).id })
    .set({ Origin: ORIGIN, Cookie: cookie })
    .expect(204)
  // Two of the three were to Jan: they count on, for everyone, but not as Jan's.
  const after = await hashes()
  expect(after.slice(0, 2)).toEqual(['', ''])
  expect(before).toContain(after[2])
  expect(await testDb.db.$count(authVerifications)).toBe(0)
})
