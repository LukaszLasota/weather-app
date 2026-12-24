import { APIError } from 'better-auth/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthSetup } from './auth-config.js'
import { AccountsUnavailableError, NotSignedInError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import type { Auth } from './auth.js'

const setup: AuthSetup = {
  state: 'on',
  config: {
    origin: 'https://weather.example',
    secret: 's'.repeat(32),
    google: null,
    github: { clientId: 'id', clientSecret: 'secret' },
    mail: null
  }
}

describe('signing out', () => {
  it.each(['signOut', 'signOutEverywhere'] as const)(
    '%s fails, and keeps the cookie, when only the delete fails',
    async (action) => {
      const lost = () => Promise.reject(Object.assign(new Error(), { code: 'ECONNRESET' }))
      const signOut = vi.fn()
      const auth = {
        api: {
          getSession: () =>
            Promise.resolve({
              response: { session: { token: 'token' }, user: { id: 'user' } },
              headers: new Headers()
            }),
          signOut
        },
        $context: Promise.resolve({
          internalAdapter: { deleteSession: lost, deleteUserSessions: lost }
        })
      } as unknown as Auth
      const service = new AuthService(setup, auth)
      const error: unknown = await service[action]({}, 'user').catch((reason: unknown) => reason)
      expect(error).toBeInstanceOf(AccountsUnavailableError)
      expect(error).toMatchObject({ code: 'ECONNRESET' })
      expect(signOut).not.toHaveBeenCalled()
    }
  )
})

describe('coming back from a provider', () => {
  afterEach(() => vi.useRealTimers())

  it('opens a page of ours when the provider never answers', async () => {
    vi.useFakeTimers()
    const auth = { api: { callbackOAuth: () => new Promise(() => {}) } } as unknown as Auth
    const answer = new AuthService(setup, auth).finishAtProvider('github', {}, {})
    await vi.advanceTimersByTimeAsync(15_000)
    expect(await answer).toEqual({
      value: {
        location: 'https://weather.example/en/account/sign-in/?error=failed',
        picture: null,
        signedIn: false
      },
      cookies: []
    })
  })
})

describe('starting to link a provider', () => {
  // Better Auth answers 401 also when the query for the session failed.
  it.each([
    ['is still signed in', { session: {}, user: {} }, AccountsUnavailableError],
    ['is not signed in any more', null, NotSignedInError]
  ])('asks again after a 401 whether the person %s', async (_case, session, expected) => {
    const auth = {
      api: {
        linkSocialAccount: () => Promise.reject(new APIError('UNAUTHORIZED')),
        getSession: () => Promise.resolve({ response: session, headers: new Headers() })
      }
    } as unknown as Auth
    const answer = new AuthService(setup, auth).startLinking({}, 'github', 'pl')
    await expect(answer).rejects.toThrow(expected)
  })

  it('is refused for a provider without credentials', async () => {
    const answer = new AuthService(setup, {} as Auth).startLinking({}, 'google', 'pl')
    await expect(answer).rejects.toThrow(AccountsUnavailableError)
  })
})

it('offers a password when mail can go out, and the providers that have credentials', () => {
  const service = new AuthService(setup, {} as Auth)
  expect(service.options()).toEqual({ password: false, google: false, github: true, mail: 'ok' })
  const withMail = new AuthService(setup, {} as Auth, { state: 'failing' })
  expect(withMail.options()).toMatchObject({ password: true, mail: 'failing' })
})
