import type { PushTarget } from '@weatherhub/shared'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from 'node:crypto'
import { pushTargets } from '../src/db/schema.js'
import type { PushConfig } from '../src/push/push-config.js'

/** A new pair of VAPID keys, or of a browser's own. */
export function keyPair() {
  const curve = createECDH('prime256v1')
  curve.generateKeys()
  return {
    publicKey: curve.getPublicKey('base64url'),
    // Without the zeros it begins with, one key in 256 is shorter.
    privateKey: Buffer.from(curve.getPrivateKey('hex').padStart(64, '0'), 'hex').toString(
      'base64url'
    )
  }
}

export const pushConfig = (origin = 'https://weather.example'): PushConfig => ({
  origin,
  subject: origin,
  ...keyPair()
})

/** A browser that has subscribed, and can open what it is sent (RFC 8291). */
export function subscribed(
  endpoint = `https://fcm.googleapis.com/fcm/send/${randomBytes(8).toString('hex')}`
) {
  const curve = createECDH('prime256v1')
  curve.generateKeys()
  const auth = randomBytes(16)
  const target: PushTarget = {
    endpoint,
    keys: { p256dh: curve.getPublicKey('base64url'), auth: auth.toString('base64url') }
  }
  function open(body: Uint8Array): unknown {
    const bytes = Buffer.from(body)
    // salt (16), record size (4), length of the sender's key (1), that key, the record
    const salt = bytes.subarray(0, 16)
    const sender = bytes.subarray(21, 21 + bytes[20]!)
    const record = bytes.subarray(21 + bytes[20]!)
    const derive = (key: Buffer, saltOf: Buffer, info: Buffer, length: number) =>
      Buffer.from(hkdfSync('sha256', key, saltOf, info, length))
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), curve.getPublicKey(), sender])
    const secret = derive(curve.computeSecret(sender), auth, info, 32)
    const key = derive(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
    const nonce = derive(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
    const decipher = createDecipheriv('aes-128-gcm', key, nonce)
    decipher.setAuthTag(record.subarray(-16))
    const plain = Buffer.concat([decipher.update(record.subarray(0, -16)), decipher.final()])
    // The text ends with a 2 and any number of zeros.
    return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString())
  }
  return { target, open }
}

/** Turns notifications on for a session, in the database alone. */
export async function notify(
  db: MySql2Database,
  { id: userId, sessionId }: { id: string; sessionId: string }
): Promise<void> {
  const { endpoint, keys } = subscribed().target
  const id = randomUUID()
  const row = { id, userId, sessionId, endpoint, endpointHash: id, ...keys, lang: 'pl' as const }
  await db.insert(pushTargets).values({ ...row, createdAt: new Date() })
}
