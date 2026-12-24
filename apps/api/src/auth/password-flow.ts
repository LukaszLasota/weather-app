import { AsyncLocalStorage } from 'node:async_hooks'

/** What Better Auth tells its callbacks about a password on the way, but not its caller. */
export interface PasswordFlow {
  /** For the link to a new password; none when nobody has an account with the address. */
  token?: string
  /** Whose password has just been changed. */
  user?: { id: string; email: string }
  /** The stored hash that a password was compared with. */
  hash?: string
}

export const passwordFlow = new AsyncLocalStorage<PasswordFlow>()

/** Adds to the flow this code runs in, if any. */
export function noteInPasswordFlow(found: PasswordFlow): Promise<void> {
  Object.assign(passwordFlow.getStore() ?? {}, found)
  return Promise.resolve()
}
