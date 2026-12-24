import { drizzle } from 'drizzle-orm/mysql2'
import { describe, expect, it } from 'vitest'
import { createAuth } from './auth.js'

const auth = createAuth(
  {
    origin: 'https://weather.example',
    secret: 'an-invented-secret-for-the-tests-0123456789',
    google: null,
    github: null,
    mail: null
  },
  drizzle.mock()
)

describe('the cookies of Better Auth', () => {
  it('all belong to this host only, the ones of a sign-in at Google or GitHub too', async () => {
    const { authCookies, createAuthCookie } = await auth.$context
    const cookies = [
      ...Object.values(authCookies),
      ...['state', 'oauth_state', 'pkce_code_verifier'].map((name) => createAuthCookie(name))
    ]
    expect(cookies.length).toBeGreaterThan(5)
    for (const { name, attributes } of cookies) {
      expect(name).toMatch(/^__Host-weatherhub\./)
      // Browsers drop a __Host- cookie without these.
      expect(attributes).toMatchObject({ secure: true, path: '/', httpOnly: true, sameSite: 'lax' })
      expect(attributes.domain).toBeUndefined()
    }
  })
})
