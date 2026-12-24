import { vi } from 'vitest'

/** The smallest things that begin like an image. */
export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
export const JPEG = Buffer.from('ffd8ffe000104a46494600010100', 'hex')

export interface Person {
  id: string
  email?: string | null
  verified?: boolean
  name?: string
  picture?: string
}

type Reply = (init: RequestInit) => Response | Promise<Response>

const json = (body: unknown, status = 200) => Response.json(body, { status })

/** An unsigned ID token: Better Auth gets it from Google itself, so it only decodes it. */
const idToken = (claims: object) =>
  ['{"alg":"none"}', JSON.stringify(claims), 'x']
    .map((part) => Buffer.from(part).toString('base64url'))
    .join('.')

/**
 * Google and GitHub as the API sees them: `who` signs in there. Answers can
 * be replaced by address; a call anywhere else fails the test that made it.
 */
export function stubProviders() {
  const calls: string[] = []
  const replies = new Map<string, Reply>()
  const fetchStub = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : input)
    calls.push(url.href)
    const reply = replies.get(`${url.host}${url.pathname}`) ?? replies.get(url.host)
    if (!reply) throw new Error(`An unexpected call to ${url.host}`)
    const response = await reply(init)
    if (!response.headers.has('location') || init.redirect === 'manual') return response
    if (init.redirect === 'error') throw new TypeError('An unexpected redirect')
    return new Response(PNG)
  })
  vi.stubGlobal('fetch', fetchStub)

  const tokens = {
    access_token: 'secret-access',
    refresh_token: 'secret-refresh',
    expires_in: 3600
  }
  return {
    calls,
    reply: (address: string, reply: Reply) => replies.set(address, reply),
    reset() {
      calls.length = 0
      replies.clear()
      replies.set('lh3.googleusercontent.com', () => new Response(PNG))
      replies.set('avatars.githubusercontent.com', () => new Response(JPEG))
    },
    google({ id, email, verified = true, name = 'Jan Kowalski', picture }: Person) {
      const claims = { sub: id, email, email_verified: verified, name, picture }
      replies.set('oauth2.googleapis.com/token', () =>
        json({ ...tokens, token_type: 'Bearer', id_token: idToken(claims) })
      )
    },
    github({ id, email, verified = true, name, picture }: Person) {
      replies.set('github.com/login/oauth/access_token', () =>
        json({ ...tokens, token_type: 'bearer', scope: 'user:email' })
      )
      replies.set('api.github.com/user', () =>
        json({ id: Number(id), login: 'jank', name, email: null, avatar_url: picture })
      )
      replies.set('api.github.com/user/emails', () =>
        json(email ? [{ email, verified, primary: true }] : [])
      )
    }
  }
}
