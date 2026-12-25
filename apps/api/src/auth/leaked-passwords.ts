import { Logger } from '@nestjs/common'
import { createHash } from 'node:crypto'
import { readBody } from '../http/read-body.js'

/** Whether a password is among those that leaked from other sites. */
export type LeakCheck = (password: string) => Promise<boolean>

const RANGE = 'https://api.pwnedpasswords.com/range/'
/** Characters of the hash, of 40, that leave our server. */
const PREFIX = 5
/** Someone is waiting. */
const TIMEOUT_MS = 2000
/** They send less than 100 kB. */
const MAX_BYTES = 500_000
/** They ask who is calling; which site it is, is not their concern. */
const HEADERS = { 'add-padding': 'true', 'user-agent': 'password check of a weather site' }

const logger = new Logger('LeakedPasswords')

/**
 * Asks Have I Been Pwned for the hashes that begin like this one, and looks
 * for it here: the password itself, and which of the many answers was
 * meant, stay with us. Nothing of it is cached, because that would be a note
 * about someone's password. Without a good answer the password passes: a
 * sign-up must not depend on another service, and the most common ones are
 * refused by weak-passwords.ts anyway.
 */
export async function isLeakedPassword(password: string, timeoutMs = TIMEOUT_MS): Promise<boolean> {
  // The form that password-hashing.ts stores: accents can be typed in two ways.
  const hash = createHash('sha1').update(password.normalize('NFKC')).digest('hex').toUpperCase()
  const rest = hash.slice(PREFIX)
  try {
    const response = await fetch(RANGE + hash.slice(0, PREFIX), {
      headers: HEADERS,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      throw new Error(`HTTP ${response.status}`)
    }
    const lines = (await readBody(response, MAX_BYTES)).toString('latin1').split(/\r?\n/)
    if (!/^[0-9A-F]{35}:\d+$/.test(lines[0] ?? '')) throw new Error('not a list')
    // The lines added as padding have the count 0.
    return lines.some((line) => line.startsWith(`${rest}:`) && line !== `${rest}:0`)
  } catch (error) {
    logger.warn(`No answer about leaked passwords (${error instanceof Error ? error.message : ''})`)
    return false
  }
}
