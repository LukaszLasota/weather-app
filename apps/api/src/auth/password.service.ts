import type {
  EmailConfirmation,
  PasswordForgotten,
  PasswordReset,
  PasswordSignIn,
  SignUp
} from '@weatherhub/shared'
import { createEmailVerificationToken, isAPIError } from 'better-auth/api'
import { verifyJWT } from 'better-auth/crypto'
import { and, eq } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import type { AccountMailer } from './account-mailer.js'
import { query, retried } from './account-query.js'
import { PasswordLimits } from './attempt-limiter.js'
import type { AuthSetup } from './auth-config.js'
import {
  AccountsUnavailableError,
  InvalidTokenError,
  WrongCredentialsError
} from './auth-errors.js'
import { logAuth } from './auth-log.js'
import { unavailable } from './auth.service.js'
import { type Auth, CONFIRMATION_SECONDS } from './auth.js'
import { type PasswordFlow, passwordFlow } from './password-flow.js'
import type { Language } from './sign-in-pages.js'

/**
 * The least time an answer takes that must not tell whether an address has an
 * account: longer than either way through takes.
 */
export const EVEN_MS = Symbol('EVEN_MS')
export const EVEN_MS_DEFAULT = 800

/**
 * Accounts with a password. Better Auth checks and stores the passwords and
 * the sessions; what an account may do before its address is confirmed, the
 * limits and the mails are ours.
 *
 * An unconfirmed account is only a sign-up that waits: it never has a
 * session, so whoever opened it with someone else's address gets nothing and
 * loses nothing when it goes.
 */
export class PasswordService {
  constructor(
    private readonly setup: AuthSetup,
    private readonly auth: Auth | null,
    private readonly db: MySql2Database,
    private readonly mailer: AccountMailer | null,
    private readonly evenMs = EVEN_MS_DEFAULT,
    private readonly limits = new PasswordLimits(),
    private readonly clock: () => Date = () => new Date()
  ) {}

  /**
   * Opens an account that waits for its address to be confirmed. The answer
   * is the same for an address that has an account already: its owner learns
   * that from a mail.
   */
  async signUp({ lang, name, email, password }: SignUp, client: string): Promise<void> {
    const { auth, mailer } = this.required()
    this.limits.signUps.take(client)
    await mailer.assertOpen('account')
    await this.evenly(async () => {
      const { password: hashing } = await known(auth.$context)
      const hash = await known(hashing.hash(password))
      // First the mail: without one, a sign-up that waits must stay as it is.
      if (!(await mailer.reserve(email, 'account'))) return
      const id = await retried(() => this.register(name, email, hash))
      if (id === null) mailer.post({ kind: 'exists', to: email, lang }, { toAnyone: true })
      else await this.askToConfirm(id, email, lang, { toAnyone: true })
    })
  }

  /** The cookies of the new session. */
  async signIn({ lang, email, password }: PasswordSignIn, client: string): Promise<string[]> {
    this.required()
    return this.guarded(client, email, async () => {
      try {
        return await this.openSession(email, password)
      } catch (error) {
        if (codeOf(error) !== 'EMAIL_NOT_VERIFIED') throw error
        // The same answer as to a wrong password. Otherwise signing up with
        // someone else's address, and then signing in, would tell whether it
        // has an account: only without one does the new password work.
        this.askAgain(email, lang)
        throw new WrongCredentialsError()
      }
    })
  }

  /**
   * Confirms the address of a sign-up and signs in: the cookies of the
   * session. The password shows that the person who got the mail is the one
   * who signed up; otherwise a stranger's password would open an account with
   * a confirmed address.
   */
  async confirm({ token, password }: EmailConfirmation, client: string): Promise<string[]> {
    const { auth, secret } = this.required()
    const link = await verifyJWT<{ email?: string; userId?: string }>(token, secret)
    if (!link?.email || !link.userId) throw new InvalidTokenError()
    const { email, userId } = link
    // A newer sign-up with this address is another row, so an older link ends here.
    const waiting = await this.waiting(and(eq(users.id, userId), eq(users.email, email)))
    if (!waiting) throw new InvalidTokenError()
    const { hash } = waiting
    return this.guarded(client, email, async () => {
      const context = await auth.$context
      if (!(await context.password.verify({ hash, password }))) throw new WrongCredentialsError()
      // By id, and not by address as Better Auth does it: the row may have made
      // way for the sign-up of a stranger since.
      const [{ affectedRows }] = await query(() =>
        this.db
          .update(users)
          .set({ emailVerified: true })
          .where(and(eq(users.id, userId), eq(users.emailVerified, false)))
      )
      if (affectedRows === 0) throw new InvalidTokenError()
      return this.openSession(email, password)
    })
  }

  /** Sends a link for a new password, if the address has an account; the answer does not say. */
  async forgot({ lang, email }: PasswordForgotten, client: string): Promise<void> {
    const { auth, mailer } = this.required()
    this.limits.resets.take(client)
    await mailer.assertOpen('reset')
    await this.evenly(async () => {
      const flow: PasswordFlow = {}
      await known(passwordFlow.run(flow, () => auth.api.requestPasswordReset({ body: { email } })))
      const { token } = flow
      if (token && (await mailer.reserve(email, 'reset')))
        mailer.post({ kind: 'reset', to: email, lang, token })
    })
  }

  /**
   * Sets a new password, signs out every device, and confirms the address:
   * the link came to it. Also the way to add a password to an account opened
   * with Google or GitHub.
   */
  async reset({ token, password }: PasswordReset): Promise<void> {
    const { auth } = this.required()
    const flow: PasswordFlow = {}
    await known(
      passwordFlow.run(flow, () =>
        auth.api.resetPassword({ body: { token, newPassword: password } })
      )
    )
    const { user } = flow
    if (!user) throw new AccountsUnavailableError()
    this.limits.failures.forget(user.email)
    // A sign-up that waited may be a stranger's: the name they typed goes too.
    const name = user.email.slice(0, user.email.lastIndexOf('@'))
    await retried(() =>
      query(() =>
        this.db.transaction(async (tx) => {
          await tx
            .update(users)
            .set({ emailVerified: true, name })
            .where(and(eq(users.id, user.id), eq(users.emailVerified, false)))
          // Once more, now that the password is written: a session opened meanwhile
          // with the old one is gone however the database keeps the two apart.
          await tx.delete(sessions).where(eq(sessions.userId, user.id))
          // Other links sent before the change must not change it back.
          await tx.delete(authVerifications).where(eq(authVerifications.value, user.id))
        })
      )
    )
  }

  /** The id of the new account, or null when the address has a confirmed one. */
  private register(name: string, email: string, password: string): Promise<string | null> {
    const now = this.clock()
    const times = { createdAt: now, updatedAt: now }
    return query(() =>
      this.db.transaction(async (tx) => {
        const [before] = await tx
          .select({ id: users.id, confirmed: users.emailVerified })
          .from(users)
          .where(eq(users.email, email))
          .for('update')
        if (before?.confirmed) return null
        // The newest sign-up counts. The link of the one before names its id.
        if (before) await tx.delete(users).where(eq(users.id, before.id))
        const id = randomUUID()
        await tx.insert(users).values({ id, name, email, emailVerified: false, ...times })
        await tx.insert(authAccounts).values({
          id: randomUUID(),
          userId: id,
          providerId: 'credential',
          accountId: id,
          password,
          ...times
        })
        return id
      })
    )
  }

  /** A sign-up whose address nobody has confirmed yet. */
  private async waiting(which: ReturnType<typeof and>) {
    const [found] = await query(() =>
      this.db
        .select({ id: users.id, hash: authAccounts.password })
        .from(users)
        .innerJoin(
          authAccounts,
          and(eq(authAccounts.userId, users.id), eq(authAccounts.providerId, 'credential'))
        )
        .where(and(which, eq(users.emailVerified, false)))
    )
    return found?.hash ? { id: found.id, hash: found.hash } : null
  }

  /** The cookies of a new session; throws Better Auth's error when there is none. */
  private async openSession(email: string, password: string): Promise<string[]> {
    const { auth } = this.required()
    const flow: PasswordFlow = {}
    const { headers, response } = await passwordFlow.run(flow, () =>
      auth.api.signInEmail({ body: { email, password }, returnHeaders: true })
    )
    // A new password set since the check has ended every session but this one.
    // The lock waits for a change that is being written.
    const [now] = await query(() =>
      this.db
        .select({ hash: authAccounts.password })
        .from(authAccounts)
        .where(
          and(eq(authAccounts.userId, response.user.id), eq(authAccounts.providerId, 'credential'))
        )
        .for('update')
    )
    if (now?.hash !== flow.hash) {
      await query(() => this.db.delete(sessions).where(eq(sessions.token, response.token)))
      throw new WrongCredentialsError()
    }
    return headers.getSetCookie()
  }

  /** Sends another link to a sign-up that waits, without holding up the answer: its time would tell. */
  private askAgain(email: string, lang: Language): void {
    const again = async () => {
      const waiting = await this.waiting(eq(users.email, email))
      if (waiting && (await this.required().mailer.reserve(email, 'again')))
        await this.askToConfirm(waiting.id, email, lang)
    }
    again().catch((error: unknown) => logAuth('error', 'A link was not sent again', error))
  }

  private async askToConfirm(
    userId: string,
    email: string,
    lang: Language,
    { toAnyone = false } = {}
  ): Promise<void> {
    const { mailer, secret } = this.required()
    const token = await createEmailVerificationToken(
      secret,
      email,
      undefined,
      CONFIRMATION_SECONDS,
      { userId }
    )
    mailer.post({ kind: 'confirm', to: email, lang, token }, { toAnyone })
  }

  /** Runs a check of a password within the limits; only a wrong one counts against the address. */
  private async guarded<T>(client: string, email: string, check: () => Promise<T>): Promise<T> {
    const { tries, failures } = this.limits
    tries.take(client)
    // Counted before, given back after: many at once cannot slip past the limit.
    const giveBack = failures.take(email)
    try {
      const result = await check()
      giveBack()
      return result
    } catch (error) {
      const wrong = codeOf(error) === 'INVALID_EMAIL_OR_PASSWORD'
      if (wrong || error instanceof WrongCredentialsError) throw new WrongCredentialsError()
      giveBack()
      throw refusal(error)
    }
  }

  private async evenly(work: () => Promise<void>): Promise<void> {
    await Promise.all([work(), delay(this.evenMs)])
  }

  private required() {
    if (!this.auth || !this.mailer || this.setup.state !== 'on')
      throw new AccountsUnavailableError()
    return { auth: this.auth, mailer: this.mailer, secret: this.setup.config.secret }
  }
}

/** Better Auth's codes for a link that no longer works. */
const BAD_LINK = new Set(['INVALID_TOKEN', 'TOKEN_EXPIRED', 'USER_NOT_FOUND'])

const codeOf = (error: unknown) => (isAPIError(error) ? error.body?.code : undefined)

function refusal(error: unknown): Error {
  if (error instanceof InvalidTokenError) return error
  return BAD_LINK.has(codeOf(error) ?? '') ? new InvalidTokenError() : unavailable(error)
}

/** Waits for Better Auth, with an error of ours in place of its own. */
async function known<T>(call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    throw refusal(error)
  }
}
