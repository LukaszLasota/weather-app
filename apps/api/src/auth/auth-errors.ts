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
