import { hashPassword, verifyPassword } from 'better-auth/crypto'
import { Gate } from './gate.js'

/** Each hash takes 32 MB, and two of the four threads Node has for such work. */
const AT_ONCE = 2
/** About three seconds of work. More than that waiting is a flood. */
const MAX_WAITING = 40

/** Better Auth's own scrypt, for all of the process a few at a time. */
export function passwordHashing(gate = new Gate(AT_ONCE, MAX_WAITING)) {
  return {
    hash: (password: string) => gate.run(() => hashPassword(password)),
    verify: ({ hash, password }: { hash: string; password: string }) =>
      gate.run(() => verifyPassword({ hash, password }))
  }
}
