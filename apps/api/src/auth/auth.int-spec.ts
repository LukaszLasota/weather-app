import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DAY_MS, authConfig as config, sessionCookie } from '../../test/accounts.js'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import { AccountMismatchError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { type Auth, SESSION_DAYS, createAuth } from './auth.js'

let testDb: TestDb
let auth: Auth
let service: AuthService
beforeAll(async () => {
  testDb = await openTestDb()
  auth = createAuth(config, testDb.db)
  service = new AuthService({ state: 'on', config }, auth)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'users', 'auth_verifications'))

const store = async () => (await auth.$context).internalAdapter

async function addUser(email = 'jan@example.com') {
  return (await store()).createUser(
    { name: 'Jan', email, emailVerified: true },
    { method: 'email-password' }
  )
}

/** Signs a person in, as if from a browser, and returns the headers it would send. */
async function signIn(userId: string) {
  const session = await (await store()).createSession(userId)
  return { token: session.token, headers: { cookie: sessionCookie(session.token) } }
}

describe('the account tables', () => {
  it('hold everything Better Auth writes, but the fields we refuse to keep', async () => {
    const context = (await auth.$context) as unknown as {
      explicitSchemaCheck: () => Promise<void> | undefined
    }
    const error: unknown = await (async () => context.explicitSchemaCheck())().then(
      () => null,
      (reason: unknown) => reason
    )
    const { findings } = error as {
      findings: { kind: string; table: string; column?: string }[]
    }
    expect(findings.map((found) => `${found.kind} ${found.table}.${found.column}`).sort()).toEqual([
      'missing-column account.accessToken',
      'missing-column account.accessTokenExpiresAt',
      'missing-column account.idToken',
      'missing-column account.refreshToken',
      'missing-column account.refreshTokenExpiresAt',
      'missing-column account.scope',
      'missing-column session.ipAddress',
      'missing-column session.userAgent'
    ])
  })

  it('tell apart addresses that differ in an accent, but not in case', async () => {
    const jose = await addUser('jose@example.com')
    const other = await addUser('josé@example.com')
    expect(other.id).not.toBe(jose.id)
    const found = await (await store()).findUserByEmail('JOSÉ@example.com')
    expect(found?.user.id).toBe(other.id)
    await expect(addUser('Jose@example.com')).rejects.toThrow()
  })

  it('keep no tokens of Google or GitHub, when linked and at a later sign-in', async () => {
    const user = await addUser()
    const tokens = {
      accessToken: 'secret-access',
      refreshToken: 'secret-refresh',
      idToken: 'secret-id',
      accessTokenExpiresAt: new Date(),
      refreshTokenExpiresAt: new Date(),
      scope: 'openid'
    }
    const account = await (
      await store()
    ).linkAccount({ userId: user.id, providerId: 'google', accountId: '123', ...tokens })
    await (await store()).updateAccount(account.id, tokens)
    const rows = await testDb.db.select().from(authAccounts)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: user.id, providerId: 'google', accountId: '123' })
    expect(JSON.stringify(rows)).not.toContain('secret')
  })

  it('forget the sessions and the ways to sign in with the person', async () => {
    const user = await addUser()
    await signIn(user.id)
    await (await store()).linkAccount({ userId: user.id, providerId: 'github', accountId: '9' })
    await testDb.db.delete(users).where(eq(users.id, user.id))
    expect(await testDb.db.select().from(sessions)).toEqual([])
    expect(await testDb.db.select().from(authAccounts)).toEqual([])
  })
})

describe('AuthService', () => {
  it('does not take a cookie that a site next door has set for ours', async () => {
    const jan = await addUser()
    const other = await addUser('other@example.com')
    const { headers } = await signIn(jan.id)
    const planted = `\u00a0${(await signIn(other.id)).headers.cookie}`
    // Browsers send the one with the longer path first, and the first one counts.
    const both = await service.person({ cookie: `${planted}; ${headers.cookie}` })
    expect(both.value?.account.id).toBe(jan.id)
    expect((await service.person({ cookie: planted })).value).toBeNull()
  })

  it('knows the person by the cookie', async () => {
    const user = await addUser()
    const { headers } = await signIn(user.id)
    expect(await service.person(headers)).toEqual({
      value: {
        account: {
          id: user.id,
          name: 'Jan',
          email: 'jan@example.com',
          image: null,
          createdAt: user.createdAt.toISOString()
        },
        sessionId: expect.any(String) as string,
        signedInAt: expect.any(Date) as Date
      },
      cookies: []
    })
  })

  it('takes no cookie with a wrong signature', async () => {
    const { token } = await signIn((await addUser()).id)
    const cookie = `__Host-weatherhub.session_token=${token}.${encodeURIComponent('A'.repeat(43) + '=')}`
    expect((await service.person({ cookie })).value).toBeNull()
  })

  it('renews a session a day old, with a cookie bound to this host', async () => {
    const { headers, token } = await signIn((await addUser()).id)
    const almost = new Date(Date.now() + (SESSION_DAYS - 1) * DAY_MS - 60_000)
    await testDb.db.update(sessions).set({ expiresAt: almost }).where(eq(sessions.token, token))

    const { value, cookies } = await service.person(headers)
    expect(value).not.toBeNull()
    expect(cookies).toHaveLength(1)
    expect(cookies[0]).toMatch(/^__Host-weatherhub\.session_token=/)
    expect(cookies[0]).toMatch(/; Path=\/(;|$)/)
    expect(cookies[0]).toMatch(/; Secure/)
    expect(cookies[0]).toMatch(/; HttpOnly/)
    expect(cookies[0]).toMatch(/; SameSite=Lax/i)
    expect(cookies[0]).not.toMatch(/Domain=/i)
    const [row] = await testDb.db.select().from(sessions)
    expect(row!.expiresAt.getTime()).toBeGreaterThan(almost.getTime() + DAY_MS / 2)
  })

  // Better Auth answers 401 when the row is gone after the renewal; a failed
  // query must stay apart from that, or an outage would sign people out.
  describe('when the renewal does not go through', () => {
    async function renew(execute: () => Promise<unknown>) {
      const { headers, token } = await signIn((await addUser()).id)
      const almost = new Date(Date.now() + (SESSION_DAYS - 2) * DAY_MS)
      await testDb.db.update(sessions).set({ expiresAt: almost }).where(eq(sessions.token, token))
      const update = () => ({ set: () => ({ where: () => ({ execute }) }) })
      const db = new Proxy(testDb.db, {
        get: (target, key) => (key === 'update' ? update : (Reflect.get(target, key) as unknown))
      })
      return new AuthService({ state: 'on', config }, createAuth(config, db)).person(headers)
    }

    it('says unavailable when the query fails', async () => {
      const deadlock = Object.assign(new Error(), { code: 'ER_LOCK_DEADLOCK' })
      await expect(renew(() => Promise.reject(deadlock))).rejects.toMatchObject({
        name: 'AccountsUnavailableError',
        code: 'ER_LOCK_DEADLOCK'
      })
    })

    it('says signed out when the session has gone meanwhile', async () => {
      const { value, cookies } = await renew(async () => testDb.db.delete(sessions))
      expect(value).toBeNull()
      expect(cookies.join()).toMatch(/__Host-weatherhub\.session_token=;.*Max-Age=0/)
    })
  })

  it('clears the cookie of a session that has ended, and its row', async () => {
    const { headers, token } = await signIn((await addUser()).id)
    await testDb.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.token, token))
    const { value, cookies } = await service.person(headers)
    expect(value).toBeNull()
    expect(cookies.join()).toMatch(/__Host-weatherhub\.session_token=;.*Max-Age=0/)
    expect(await testDb.db.select().from(sessions)).toEqual([])
  })

  it('signs out on this device only', async () => {
    const user = await addUser()
    const [phone, laptop] = [await signIn(user.id), await signIn(user.id)]
    const { cookies } = await service.signOut(phone.headers)
    expect(cookies.join()).toMatch(/__Host-weatherhub\.session_token=;.*Max-Age=0/)
    expect((await service.person(phone.headers)).value).toBeNull()
    expect((await service.person(laptop.headers)).value?.account.id).toBe(user.id)
  })

  it('signs out everywhere, and no one else', async () => {
    const [jan, ola] = [await addUser(), await addUser('ola@example.com')]
    const [phone, laptop, other] = [
      await signIn(jan.id),
      await signIn(jan.id),
      await signIn(ola.id)
    ]
    // Their own page, in a browser where someone else has signed in since.
    await expect(service.signOutEverywhere(other.headers, jan.id)).rejects.toThrow(
      AccountMismatchError
    )
    expect((await service.person(other.headers)).value?.account.id).toBe(ola.id)
    const { cookies } = await service.signOutEverywhere(phone.headers, jan.id)
    expect(cookies.join()).toMatch(/__Host-weatherhub\.session_token=;.*Max-Age=0/)
    expect((await service.person(phone.headers)).value).toBeNull()
    expect((await service.person(laptop.headers)).value).toBeNull()
    expect((await service.person(other.headers)).value?.account.id).toBe(ola.id)
    expect((await service.signOutEverywhere(phone.headers, jan.id)).value).toBe(false)
  })

  it('stores of the browser no more than its name', async () => {
    await signIn((await addUser()).id)
    const [row] = await testDb.db.select().from(sessions)
    expect(Object.keys(row!).sort()).toEqual([
      'createdAt',
      'device',
      'expiresAt',
      'id',
      'token',
      'updatedAt',
      'userId'
    ])
    expect(await testDb.db.select().from(authVerifications)).toEqual([])
  })
})
