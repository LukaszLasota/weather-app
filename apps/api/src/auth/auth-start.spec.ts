import { Logger } from '@nestjs/common'
import { drizzle } from 'drizzle-orm/mysql2'
import { afterEach, expect, it, vi } from 'vitest'
import type { AuthConfig } from './auth-config.js'
import { AccountsUnavailableError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { createAuth } from './auth.js'

vi.mock('better-auth/adapters/drizzle', () => ({
  drizzleAdapter: () => () => {
    throw new Error('the adapter does not start')
  }
}))
afterEach(() => vi.restoreAllMocks())

// Vitest fails a run with an unhandled rejection, which would end the API.
it('a failed start of Better Auth is logged and only closes the accounts', async () => {
  const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
  const config: AuthConfig = {
    origin: 'https://weather.example',
    secret: 's'.repeat(32),
    google: null,
    github: null,
    mail: null
  }
  const service = new AuthService({ state: 'on', config }, createAuth(config, drizzle.mock()))
  await expect(service.account({})).rejects.toThrow(AccountsUnavailableError)
  expect(error).toHaveBeenCalledWith('Accounts failed to start')
})
