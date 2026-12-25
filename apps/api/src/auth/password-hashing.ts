import { verifyPassword } from 'better-auth/crypto'
import { type ScryptOptions, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Gate } from './gate.js'
import { noteInPasswordFlow } from './password-flow.js'

/**
 * One of the settings OWASP lists as the least for scrypt (Password Storage
 * Cheat Sheet): 16 MB. Better Auth's own take twice the memory for less than
 * half of the work.
 */
const COST = { N: 2 ** 14, r: 8, p: 5 }
/** Kept with every hash, so that these can change. */
const PREFIX = `scrypt:${COST.N}:${COST.r}:${COST.p}:`
const KEY_BYTES = 64

/** Each takes 16 MB and one of the four threads Node has for such work. */
const AT_ONCE = 2
/** About three seconds of work on the server. More than that waiting is a flood. */
const MAX_WAITING = 24

function derive(password: string, salt: Buffer, cost: typeof COST): Promise<Buffer> {
  const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r }
  return new Promise((resolve, reject) => {
    // The same letters can be typed as different bytes on another keyboard.
    scrypt(password.normalize('NFKC'), salt, KEY_BYTES, options, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  })
}

async function hashOf(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt, COST)
  return `${PREFIX}${salt.toString('base64url')}:${key.toString('base64url')}`
}

async function matches(password: string, hash: string): Promise<boolean> {
  const [name, N, r, p, salt, key] = hash.split(':')
  // `salt:key`, written by Better Auth before we had settings of our own.
  if (name !== 'scrypt' || !salt || !key) return verifyPassword({ hash, password })
  const cost = { N: Number(N), r: Number(r), p: Number(p) }
  const derived = await derive(password, Buffer.from(salt, 'base64url'), cost)
  const stored = Buffer.from(key, 'base64url')
  return stored.length === derived.length && timingSafeEqual(stored, derived)
}

/** Made with other settings than the ones in use: to be made anew when its password is there. */
export const isOutdated = (hash: string): boolean => !hash.startsWith(PREFIX)

/** For Better Auth: a few at a time for all of the process. */
export function passwordHashing(gate = new Gate(AT_ONCE, MAX_WAITING)) {
  return {
    hash: (password: string) => gate.run(() => hashOf(password)),
    verify: async ({ hash, password }: { hash: string; password: string }) => {
      await noteInPasswordFlow({ hash })
      return gate.run(() => matches(password, hash))
    }
  }
}
