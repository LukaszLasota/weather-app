import type { SignInProvider } from '@weatherhub/shared'
import { readBody } from '../http/read-body.js'

export interface Avatar {
  type: string
  content: Buffer
}

const HOSTS: Record<SignInProvider, string> = {
  google: 'lh3.googleusercontent.com',
  github: 'avatars.githubusercontent.com'
}
const SIZE_PX = 96
const TIMEOUT_MS = 3000
const MAX_BYTES = 100_000

/** The first bytes of the images browsers show; the header of an answer proves nothing. */
const TYPES: [type: string, start: RegExp][] = [
  ['image/jpeg', /^ffd8ff/],
  ['image/png', /^89504e470d0a1a0a/],
  ['image/gif', /^474946383[79]61/],
  ['image/webp', /^52494646.{8}57454250/]
]

/** Downloads a small photo from the provider's own image host, and from nowhere else. */
export async function fetchAvatar(provider: SignInProvider, picture: string): Promise<Avatar> {
  const response = await fetch(smallPicture(provider, picture), {
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error('The photo is not there')
  }
  const content = await readBody(response, MAX_BYTES)
  const start = content.toString('hex', 0, 12)
  const type = TYPES.find(([, pattern]) => pattern.test(start))?.[0]
  if (!type) throw new Error('The photo is no image we know')
  return { type, content }
}

function smallPicture(provider: SignInProvider, picture: string): URL {
  const url = new URL(picture)
  if (url.protocol !== 'https:' || url.host !== HOSTS[provider])
    throw new Error('The photo is on another host')
  if (provider === 'github') url.searchParams.set('s', String(SIZE_PX))
  else url.pathname = url.pathname.replace(/=s\d+(?:-c)?$/, `=s${SIZE_PX}-c`)
  return url
}
