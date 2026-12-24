import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import type { Account, AccountOptions } from '@weatherhub/shared'
import { isAPIError } from 'better-auth/api'
import type { IncomingHttpHeaders } from 'node:http'
import { errorCode } from '../db/error-code.js'
import type { AuthSetup } from './auth-config.js'
import { AccountsUnavailableError } from './auth-errors.js'
import type { Auth } from './auth.js'

/** What Better Auth gets to see of a request; the rest has no use there. */
const PASSED_HEADERS = ['cookie', 'origin', 'referer', 'sec-fetch-site', 'sec-fetch-mode'] as const

/** An answer and the cookies (`Set-Cookie`) that must go with it. */
export interface WithCookies<T> {
  value: T
  cookies: string[]
}

export interface Person {
  account: Account
  /** When this session began; renewing it does not change that. */
  signedInAt: Date
}

type SessionStore = Pick<
  Awaited<Auth['$context']>['internalAdapter'],
  'deleteSession' | 'deleteUserSessions'
>

/** Everything the routes need from Better Auth; no other file calls it. */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly setup: AuthSetup,
    private readonly auth: Auth | null
  ) {}

  onModuleInit(): void {
    if (this.setup.state !== 'misconfigured') return
    for (const problem of this.setup.problems) this.logger.error(`Accounts are off: ${problem}`)
  }

  /** The site's own address, or null while accounts are off. */
  get origin(): string | null {
    return this.setup.state === 'on' ? this.setup.config.origin : null
  }

  /** The ways to sign in that work now. None is built yet (tasks 2 and 3 of stage 5a). */
  options(): AccountOptions {
    return { password: false, google: false, github: false }
  }

  /**
   * The person signed in, or null when there is no valid session. Throws
   * AccountsUnavailableError when that could not be found out. The cookies
   * renew the session once a day, or clear one that has ended.
   */
  async person(headers: IncomingHttpHeaders): Promise<WithCookies<Person | null>> {
    const { value, cookies } = await this.session(headers)
    return {
      value: value && { account: toAccount(value.user), signedInAt: value.session.createdAt },
      cookies
    }
  }

  /** Ends this session. Also succeeds without one, so signing out twice is no error. */
  async signOut(headers: IncomingHttpHeaders): Promise<WithCookies<void>> {
    const { value } = await this.session(headers, { disableRefresh: true })
    if (value) await this.store((store) => store.deleteSession(value.session.token))
    return { value: undefined, cookies: await this.clearCookies() }
  }

  /** Ends every session of the person signed in, on all devices; false when no one is. */
  async signOutEverywhere(headers: IncomingHttpHeaders): Promise<WithCookies<boolean>> {
    const { value, cookies } = await this.session(headers, { disableRefresh: true })
    if (!value) return { value: false, cookies }
    await this.store((store) => store.deleteUserSessions(value.user.id))
    return { value: true, cookies: await this.clearCookies() }
  }

  /**
   * The only place that decides whether someone is signed in. Better Auth's
   * endpoints for signed-in people take a failed query for "no session" and
   * answer 401, so whatever calls one must ask here first.
   */
  private async session(headers: IncomingHttpHeaders, query = { disableRefresh: false }) {
    const auth = this.required()
    try {
      const { response, headers: answer } = await auth.api.getSession({
        headers: passed(headers),
        query,
        returnHeaders: true
      })
      return { value: response, cookies: answer.getSetCookie() }
    } catch (error) {
      // The session ended while it was being renewed.
      if (isAPIError(error) && error.statusCode === 401)
        return { value: null, cookies: await this.clearCookies() }
      throw unavailable(error)
    }
  }

  /**
   * Deletes sessions directly: Better Auth's sign-out reports success when the
   * query fails, and the session would live on behind a cleared cookie.
   */
  private async store(change: (store: SessionStore) => Promise<void>): Promise<void> {
    try {
      await change((await this.required().$context).internalAdapter)
    } catch (error) {
      throw unavailable(error)
    }
  }

  /**
   * The `Set-Cookie` headers that forget a session whose row is gone.
   * Without the cookie Better Auth asks the database nothing.
   */
  async clearCookies(): Promise<string[]> {
    try {
      const { headers: answer } = await this.required().api.signOut({
        headers: new Headers(),
        returnHeaders: true
      })
      return answer.getSetCookie()
    } catch (error) {
      throw unavailable(error)
    }
  }

  private required(): Auth {
    if (!this.auth) throw new AccountsUnavailableError()
    return this.auth
  }
}

function unavailable(error: unknown): AccountsUnavailableError {
  const name = error instanceof Error ? error.name : 'unknown'
  return new AccountsUnavailableError(errorCode(error) ?? name)
}

function passed(headers: IncomingHttpHeaders): Headers {
  const result = new Headers()
  for (const name of PASSED_HEADERS) {
    const value = headers[name]
    if (typeof value === 'string') result.set(name, value)
  }
  return result
}

function toAccount(user: {
  id: string
  name: string
  email: string
  image?: string | null
  createdAt: Date
}): Account {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    createdAt: user.createdAt.toISOString()
  }
}
