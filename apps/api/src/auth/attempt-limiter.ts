import { WindowQuota } from '../http/window-quota.js'

/** No attempt from this client, or for this address, until `retryAt`. */
export class TooManyAttemptsError extends Error {
  constructor(readonly retryAt: Date) {
    super('Too many attempts')
    this.name = 'TooManyAttemptsError'
  }
}

export class AttemptLimiter extends WindowQuota {
  protected override refusal(retryAt: Date): Error {
    return new TooManyAttemptsError(retryAt)
  }
}

/** Kept in memory, so they also hold while the database is down. */
export class PasswordLimits {
  /** By client: passwords tried, signing in or confirming an address. */
  readonly tries: AttemptLimiter
  /** By client: accounts opened. One client must not use up the mail of everyone in a day. */
  readonly signUps: AttemptLimiter
  /** By client: questions to another service about a new password, so no one floods it through us. */
  readonly leakChecks: AttemptLimiter
  /** By client: new passwords asked for. */
  readonly resets: AttemptLimiter
  /**
   * By e-mail address: wrong passwords. Many clients can guess together, so
   * this counts across all of them. A stranger can lock an address with it,
   * so it holds for an hour only: they could use up its links for a new
   * password too, the other way in. Anyone can make up addresses, so past the
   * cap the least used one makes way: together they would lock out everyone.
   */
  readonly failures: AttemptLimiter

  constructor(clock?: () => number) {
    this.tries = new AttemptLimiter({ minute: 5, hour: 30 }, clock)
    this.signUps = new AttemptLimiter({ hour: 5, day: 10 }, clock)
    this.leakChecks = new AttemptLimiter({ minute: 10, hour: 30 }, clock)
    this.resets = new AttemptLimiter({ hour: 5, day: 10 }, clock)
    this.failures = new AttemptLimiter({ hour: 100 }, clock, 'replace')
  }
}
