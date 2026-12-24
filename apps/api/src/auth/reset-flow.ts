import { AsyncLocalStorage } from 'node:async_hooks'

/** What Better Auth tells its callbacks while a password is being reset, but not its caller. */
export interface ResetFlow {
  /** For the link; none when nobody has an account with the address. */
  token?: string
  /** Whose password has just been changed. */
  user?: { id: string; email: string }
}

export const resetFlow = new AsyncLocalStorage<ResetFlow>()

/** Adds to the flow this code runs in, if any. */
export function noteReset(found: ResetFlow): Promise<void> {
  Object.assign(resetFlow.getStore() ?? {}, found)
  return Promise.resolve()
}
