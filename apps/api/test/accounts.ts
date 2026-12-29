import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createHmac, randomUUID } from 'node:crypto'
import { AppModule } from '../src/app.module.js'
import type { AuthConfig, AuthSetup } from '../src/auth/auth-config.js'
import { LEAK_CHECK, MAIL_SENDER } from '../src/auth/auth.module.js'
import { SESSION_DAYS } from '../src/auth/auth.js'
import type { LeakCheck } from '../src/auth/leaked-passwords.js'
import type { MailSender } from '../src/auth/mail-sender.js'
import { EVEN_MS } from '../src/auth/password.service.js'
import type { PushSetup } from '../src/push/push-config.js'
import type { PushSender } from '../src/push/push-sender.js'
import { PUSH_SENDER, TEST_DELAY } from '../src/push/push.module.js'
import { configureApp } from '../src/configure-app.js'
import { sessions, users } from '../src/db/schema.js'
import type { App } from './api-test-app.js'

export const ORIGIN = 'https://weather.example'
export const DAY_MS = 24 * 60 * 60 * 1000
export const authConfig: AuthConfig = {
  origin: ORIGIN,
  secret: 'an-invented-secret-for-the-tests-0123456789',
  google: null,
  github: null,
  mail: null
}

/** A `Set-Cookie` header that forgets the session. */
export const CLEARED = /^__Host-weatherhub\.session_token=;.*Max-Age=0/

export const setCookies = (response: { headers: Record<string, unknown> }) =>
  (response.headers['set-cookie'] ?? []) as string[]

/** Mail settings that are never used: tests give `startAccountApp` a sender. */
export const mail: AuthConfig['mail'] = {
  route: { smtpUrl: 'smtp://127.0.0.1:1' },
  from: 'noreply@weather.example'
}

/** The whole API, with accounts on unless told otherwise, and answers as soon as they are ready. */
export async function startAccountApp(
  databaseUrl: string,
  auth: AuthSetup = { state: 'on', config: authConfig },
  send: MailSender | null = null,
  isLeaked: LeakCheck = () => Promise.resolve(false),
  push: { setup: PushSetup; send: PushSender | null; delayMs?: number } = {
    setup: { state: 'off' },
    send: null
  }
): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      AppModule.forRoot({ databaseUrl, port: 3001, version: '9.9.9', auth, push: push.setup })
    ]
  })
    .overrideProvider(MAIL_SENDER)
    .useValue(send)
    .overrideProvider(LEAK_CHECK)
    .useValue(isLeaked)
    .overrideProvider(EVEN_MS)
    .useValue(0)
    .overrideProvider(PUSH_SENDER)
    .useValue(push.send)
    .overrideProvider(TEST_DELAY)
    .useValue(push.delayMs ?? 0)
    .compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false })
  configureApp(app)
  await app.init()
  return app
}

/** The cookie of a session, signed like Better Auth's. */
export function sessionCookie(token: string): string {
  const signature = createHmac('sha256', authConfig.secret).update(token).digest('base64')
  return `__Host-weatherhub.session_token=${encodeURIComponent(`${token}.${signature}`)}`
}

/** Someone with a session that ends in `days`, signed in `minutesAgo`. */
export async function addSignedIn(
  db: MySql2Database,
  { name = 'Jan', email = 'jan@example.com', days = SESSION_DAYS, minutesAgo = 0 } = {}
): Promise<{ id: string; cookie: string; sessionId: string }> {
  const createdAt = new Date(Date.now() - minutesAgo * 60_000)
  const id = randomUUID()
  await db
    .insert(users)
    .values({ id, name, email, emailVerified: true, createdAt, updatedAt: createdAt })
  return addSession(db, id, { days, minutesAgo })
}

/** The same person on one more device. */
export async function addSession(
  db: MySql2Database,
  userId: string,
  { days = SESSION_DAYS, minutesAgo = 0 } = {}
): Promise<{ id: string; cookie: string; sessionId: string }> {
  const now = Date.now()
  const createdAt = new Date(now - minutesAgo * 60_000)
  const [id, token] = [randomUUID(), randomUUID()]
  const expiresAt = new Date(now + days * DAY_MS)
  await db
    .insert(sessions)
    .values({ id, userId, token, expiresAt, createdAt, updatedAt: createdAt })
  return { id: userId, sessionId: id, cookie: sessionCookie(token) }
}
