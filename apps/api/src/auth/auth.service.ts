import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import type { Account, AccountOptions, SignInProvider } from '@weatherhub/shared'
import { isAPIError } from 'better-auth/api'
import type { IncomingHttpHeaders } from 'node:http'
import { errorCode } from '../db/error-code.js'
import { STORAGE_TIMEOUT_MS } from '../db/storage-timeout.js'
import { within } from '../db/within.js'
import type { AccountMailer } from './account-mailer.js'
import type { AccountStore } from './account-store.js'
import type { AuthSetup } from './auth-config.js'
import { AccountMismatchError, AccountsUnavailableError, NotSignedInError } from './auth-errors.js'
import { logAuth } from './auth-log.js'
import { type Auth, COOKIE_PREFIX } from './auth.js'
import type { Picture } from './avatar-store.js'
import { ownCookies } from './own-cookies.js'
import { type SignInFlow, signInFlow } from './sign-in-flow.js'
import { type Language, linkPages, returnAddress, signInPages } from './sign-in-pages.js'

/** What Better Auth gets to see of a request; the rest has no use there. */
const PASSED_HEADERS = ['cookie', 'origin', 'referer', 'sec-fetch-site', 'sec-fetch-mode'] as const

/** An answer and the cookies (`Set-Cookie`) that must go with it. */
export interface WithCookies<T> {
  value: T
  cookies: string[]
}

export interface Person {
  account: Account
  sessionId: string
  /** When this session began; renewing it does not change that. */
  signedInAt: Date
}

/** How a return from Google or GitHub ended. */
export interface Returned {
  /** The page of ours to open now. */
  location: string
  picture: Picture | null
  /** Whether the cookies hold a new session (not after a link). */
  signedIn: boolean
}

/** What a provider sends people back with; anything else in the address is ignored. */
const RETURN_PARAMETERS = ['code', 'state', 'error', 'iss'] as const
/** Better Auth sets no limit on its calls to a provider. */
const PROVIDER_TIMEOUT_MS = 15_000

type SessionStore = Pick<
  Awaited<Auth['$context']>['internalAdapter'],
  'deleteSession' | 'deleteUserSessions'
>

/** What the routes need from Better Auth, but for passwords (see PasswordService). */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly setup: AuthSetup,
    private readonly auth: Auth | null,
    private readonly mailer: Pick<AccountMailer, 'state'> | null = null,
    private readonly providerTimeoutMs = PROVIDER_TIMEOUT_MS,
    private readonly accounts: Pick<AccountStore, 'handOverNotifications'> | null = null
  ) {}

  onModuleInit(): void {
    if (this.setup.state !== 'misconfigured') return
    for (const problem of this.setup.problems) this.logger.error(`Accounts are off: ${problem}`)
  }

  /** The site's own address, or null while accounts are off. */
  get origin(): string | null {
    return this.setup.state === 'on' ? this.setup.config.origin : null
  }

  /** The ways to sign in that work now. */
  options(): AccountOptions {
    return {
      password: this.mailer !== null,
      google: this.offers('google'),
      github: this.offers('github'),
      mail: this.mailer?.state ?? 'ok'
    }
  }

  private offers(provider: SignInProvider): boolean {
    return this.setup.state === 'on' && this.setup.config[provider] !== null
  }

  /** The provider's page to open, and the cookie that ties the way back to this browser. */
  async startSignIn(provider: SignInProvider, lang: Language): Promise<WithCookies<string>> {
    const { auth, origin } = this.requiredFor(provider)
    try {
      const { response, headers } = await auth.api.signInSocial({
        body: { provider, ...signInPages(origin, lang), disableRedirect: true },
        returnHeaders: true
      })
      return started(response.url, headers)
    } catch (error) {
      throw unavailable(error)
    }
  }

  /** The same for adding a provider to the account of the person signed in. */
  async startLinking(
    requestHeaders: IncomingHttpHeaders,
    provider: SignInProvider,
    lang: Language
  ): Promise<WithCookies<string>> {
    const { auth, origin } = this.requiredFor(provider)
    try {
      const { response, headers } = await auth.api.linkSocialAccount({
        headers: passed(requestHeaders),
        body: { provider, ...linkPages(origin, lang, provider), disableRedirect: true },
        returnHeaders: true
      })
      return started(response.url, headers)
    } catch (error) {
      // Its 401 can also be a failed query (see session).
      if (isAPIError(error) && error.statusCode === 401) {
        const { value } = await this.session(requestHeaders, { disableRefresh: true })
        if (!value) throw new NotSignedInError()
      }
      throw unavailable(error)
    }
  }

  /**
   * Ends a sign-in or a link after the provider. Always gives a page to open:
   * the person arrives here by themselves, and an error in JSON would leave
   * them nowhere.
   */
  async finishAtProvider(
    provider: SignInProvider,
    query: Record<string, unknown>,
    requestHeaders: IncomingHttpHeaders
  ): Promise<WithCookies<Returned>> {
    const { auth, origin } = this.requiredFor(provider)
    const flow: SignInFlow = {}
    let answer: Response | undefined
    try {
      answer = await within(
        this.providerTimeoutMs,
        signInFlow.run(flow, () =>
          auth.api.callbackOAuth({
            method: 'GET',
            params: { id: provider },
            query: returnParameters(query),
            headers: passed(requestHeaders),
            asResponse: true
          })
        )
      )
    } catch (error) {
      flow.over = true
      logAuth('error', 'A return from a provider failed', error)
    }
    const cookies = answer?.headers.getSetCookie() ?? []
    const redirect = answer?.headers.get('location') ?? null
    const { userId, picture, unconfirmed } = flow
    return {
      value: {
        location: returnAddress(origin, redirect, requestHeaders, unconfirmed),
        picture: userId && picture ? { userId, provider, url: picture } : null,
        signedIn: cookies.some((cookie) => cookie.startsWith(`${COOKIE_PREFIX}.session_token=`))
      },
      cookies
    }
  }

  /**
   * Ends the session a browser had before a new sign-in. Call it last: until
   * the answer with the new cookie arrives, other tabs still use the old one,
   * and a 401 in between would sign them out. Never throws; what is left ends
   * by itself after 30 days.
   *
   * `cookies` hold the new session. When it is the same person's, who has
   * signed in again to change something in the account, this device keeps its
   * notifications.
   */
  async endReplaced(headers: IncomingHttpHeaders, cookies: string[]): Promise<void> {
    const end = async () => {
      const { value } = await this.session(headers, { disableRefresh: true })
      if (!value) return
      const cookie = cookies.map((one) => one.split(';', 1)[0]).join('; ')
      const { value: now } = await this.session({ cookie }, { disableRefresh: true })
      if (now?.user.id === value.user.id)
        await this.accounts?.handOverNotifications(value.session.id, now.session.id)
      await this.store((store) => store.deleteSession(value.session.token))
    }
    try {
      await within(STORAGE_TIMEOUT_MS, end())
    } catch (error) {
      logAuth('warn', 'A replaced session was not ended', error)
    }
  }

  /**
   * The person signed in, or null when there is no valid session. Throws
   * AccountsUnavailableError when that could not be found out. The cookies
   * renew the session once a day, or clear one that has ended.
   */
  async person(headers: IncomingHttpHeaders): Promise<WithCookies<Person | null>> {
    const { value, cookies } = await this.session(headers)
    return {
      value: value && {
        account: toAccount(value.user),
        sessionId: value.session.id,
        signedInAt: value.session.createdAt
      },
      cookies
    }
  }

  /** Ends this session. Also succeeds without one, so signing out twice is no error. */
  async signOut(headers: IncomingHttpHeaders): Promise<WithCookies<void>> {
    const { value } = await this.session(headers, { disableRefresh: true })
    if (value) await this.store((store) => store.deleteSession(value.session.token))
    return { value: undefined, cookies: await this.clearCookies() }
  }

  /** Ends every session of the account, on all devices; false when no one is signed in. */
  async signOutEverywhere(
    headers: IncomingHttpHeaders,
    accountId: string
  ): Promise<WithCookies<boolean>> {
    const { value, cookies } = await this.session(headers, { disableRefresh: true })
    if (!value) return { value: false, cookies }
    if (value.user.id !== accountId) throw new AccountMismatchError()
    await this.store((store) => store.deleteUserSessions(accountId))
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

  private requiredFor(provider: SignInProvider): { auth: Auth; origin: string } {
    const { origin } = this
    if (!this.offers(provider) || origin === null) throw new AccountsUnavailableError()
    return { auth: this.required(), origin }
  }
}

function started(url: string | undefined, headers: Headers): WithCookies<string> {
  if (!url) throw new Error('No address to open')
  return { value: url, cookies: headers.getSetCookie() }
}

function returnParameters(query: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const name of RETURN_PARAMETERS) {
    const value = query[name]
    if (typeof value === 'string') result[name] = value
  }
  return result
}

export function unavailable(error: unknown): AccountsUnavailableError {
  if (error instanceof AccountsUnavailableError) return error
  const name = error instanceof Error ? error.name : 'unknown'
  return new AccountsUnavailableError(errorCode(error) ?? name)
}

function passed(headers: IncomingHttpHeaders): Headers {
  const result = new Headers()
  for (const name of PASSED_HEADERS) {
    const header = headers[name]
    const value = name === 'cookie' ? ownCookies(header ?? '') : header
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
