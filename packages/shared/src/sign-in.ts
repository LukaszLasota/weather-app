/** Where people can sign in without a password of ours. */
export const SIGN_IN_PROVIDERS = ['google', 'github'] as const
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number]

/**
 * Why someone came back from Google or GitHub without being signed in, or
 * without the two accounts linked: `?error=` on the page they return to.
 */
export const SIGN_IN_ERRORS = [
  /** They changed their mind at the provider. */
  'cancelled',
  /** The provider gave no address, or one it has not confirmed. */
  'email_not_verified',
  /** An account with this address exists: sign in the other way, then link the two. */
  'email_taken',
  /** Linking: the address there is not the one of the account. */
  'email_mismatch',
  /** Linking: it already belongs to another account here. */
  'already_linked',
  /** It took longer than 10 minutes, or was started in another browser. */
  'expired',
  'failed'
] as const
export type SignInError = (typeof SIGN_IN_ERRORS)[number]
