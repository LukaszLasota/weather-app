import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * What one return from Google or GitHub finds out on its way through Better
 * Auth, which has no place in its answer for it.
 */
export interface SignInFlow {
  /** The provider gave no address, or one it has not confirmed. */
  unconfirmed?: boolean
  /** Where the person's photo is, at the provider. */
  picture?: string
  /** Who signed in, or linked the provider. */
  userId?: string
}

export const signInFlow = new AsyncLocalStorage<SignInFlow>()

/** Adds to the flow this code runs in, if any. */
export function noteInFlow(found: SignInFlow): void {
  Object.assign(signInFlow.getStore() ?? {}, found)
}
