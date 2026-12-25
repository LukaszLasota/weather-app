import type { AccountData } from '@weatherhub/shared'

/** The session was checked, and there is none. The front forgets the account on this answer only. */
export class NotSignedInError extends Error {
  constructor() {
    super('Not signed in')
    this.name = 'NotSignedInError'
  }
}

/** A request that changes something, sent by another site. */
export class CrossSiteRequestError extends Error {
  constructor() {
    super('Cross-site request')
    this.name = 'CrossSiteRequestError'
  }
}

/**
 * Accounts are off, or whether someone is signed in could not be found out.
 * Keeps only a code of what went wrong (see errorCode): the original error
 * can hold an address or a token.
 */
export class AccountsUnavailableError extends Error {
  constructor(readonly code?: string) {
    super('Accounts unavailable')
    this.name = 'AccountsUnavailableError'
  }
}

/** The page shows another account than the one signed in, e.g. after a change in a second tab. */
export class AccountMismatchError extends Error {
  constructor() {
    super('Another account')
    this.name = 'AccountMismatchError'
  }
}

/** Another device saved first; `current` is what it saved. */
export class VersionConflictError extends Error {
  constructor(readonly current: AccountData) {
    super('Version conflict')
    this.name = 'VersionConflictError'
  }
}

/** What was asked for needs a sign-in from a moment ago. */
export class SessionNotFreshError extends Error {
  constructor() {
    super('Session not fresh')
    this.name = 'SessionNotFreshError'
  }
}

/** A new password that is among the first a stranger would try. */
export class WeakPasswordError extends Error {
  constructor() {
    super('Weak password')
    this.name = 'WeakPasswordError'
  }
}

/** A new password that has leaked from another site. */
export class LeakedPasswordError extends Error {
  constructor() {
    super('Leaked password')
    this.name = 'LeakedPasswordError'
  }
}

/** The address or the password is wrong; which of the two is never said. */
export class WrongCredentialsError extends Error {
  constructor() {
    super('Wrong credentials')
    this.name = 'WrongCredentialsError'
  }
}

/** The link from a mail is too old, was used or never came from us. */
export class InvalidTokenError extends Error {
  constructor() {
    super('Invalid token')
    this.name = 'InvalidTokenError'
  }
}

/** All mail of a day has been sent, whoever asks; the next one can go at `retryAt`. */
export class MailLimitedError extends Error {
  constructor(readonly retryAt: Date) {
    super('Mail limit reached')
    this.name = 'MailLimitedError'
  }
}

/** The only way to sign in that an account has cannot be removed. */
export class LastSignInMethodError extends Error {
  constructor() {
    super('Last sign-in method')
    this.name = 'LastSignInMethodError'
  }
}
