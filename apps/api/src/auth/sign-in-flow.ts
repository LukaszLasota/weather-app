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
  /** The person was told that it failed, so nothing may be written any more. */
  over?: boolean
}

export const signInFlow = new AsyncLocalStorage<SignInFlow>()

/** Throws in a flow that is over; within a transaction that undoes the rest of it. */
export function refuseWhenOver(): void {
  if (signInFlow.getStore()?.over) throw new Error('The return from the provider took too long')
}

/** Adds to the flow this code runs in, if any. */
export function noteInFlow(found: SignInFlow): void {
  Object.assign(signInFlow.getStore() ?? {}, found)
}
