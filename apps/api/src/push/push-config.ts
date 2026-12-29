import { createECDH } from 'node:crypto'
import type { AuthSetup } from '../auth/auth-config.js'

export interface PushConfig {
  /** The site's own address: the pages a notification opens are there. */
  origin: string
  /** What a push service can reach the sender by: this site, never anyone's e-mail. */
  subject: string
  /** The two VAPID keys, base64url. A browser takes messages only from the pair it subscribed with. */
  publicKey: string
  privateKey: string
}

/** Notifications are an extra of accounts: without their settings all the rest works as before. */
export type PushSetup =
  | { state: 'off' }
  | { state: 'misconfigured'; problems: string[] }
  | { state: 'on'; config: PushConfig }

/** Reads the settings for notifications. As with accounts, `problems` never quote a value. */
export function loadPushSetup(env: Record<string, string | undefined>, auth: AuthSetup): PushSetup {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? ''
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? ''
  if (publicKey === '' && privateKey === '') return { state: 'off' }

  const problems: string[] = []
  if (auth.state !== 'on') problems.push('VAPID_PUBLIC_KEY is set, but accounts are not on')
  if (privateKey === '') problems.push('VAPID_PUBLIC_KEY is set without VAPID_PRIVATE_KEY')
  else if (publicKey === '') problems.push('VAPID_PRIVATE_KEY is set without VAPID_PUBLIC_KEY')
  else if (!isPair(publicKey, privateKey))
    problems.push('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a pair of keys')
  if (auth.state !== 'on' || problems.length > 0) return { state: 'misconfigured', problems }

  const { origin } = auth.config
  // Push services take no http address; only a local site has one.
  const subject = origin.replace(/^http:/, 'https:')
  return { state: 'on', config: { origin, subject, publicKey, privateKey } }
}

function isPair(publicKey: string, privateKey: string): boolean {
  // Node also reads a key with padding or in plain base64, and `web-push` refuses it.
  if (!/^[\w-]{87}$/.test(publicKey) || !/^[\w-]{43}$/.test(privateKey)) return false
  try {
    const curve = createECDH('prime256v1')
    curve.setPrivateKey(privateKey, 'base64url')
    return curve.getPublicKey('base64url') === publicKey
  } catch {
    return false
  }
}
