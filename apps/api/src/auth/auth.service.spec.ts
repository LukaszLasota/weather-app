import { describe, expect, it, vi } from 'vitest'
import type { AuthSetup } from './auth-config.js'
import { AccountsUnavailableError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import type { Auth } from './auth.js'

const setup: AuthSetup = {
  state: 'on',
  config: {
    origin: 'https://weather.example',
    secret: 's'.repeat(32),
    google: null,
    github: null,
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
      const error: unknown = await service[action]({}).catch((reason: unknown) => reason)
      expect(error).toBeInstanceOf(AccountsUnavailableError)
      expect(error).toMatchObject({ code: 'ECONNRESET' })
      expect(signOut).not.toHaveBeenCalled()
    }
  )
})
