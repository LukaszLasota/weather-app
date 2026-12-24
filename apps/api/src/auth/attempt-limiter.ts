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
  /** By client: new passwords asked for. */
  readonly resets: AttemptLimiter
  /**
   * By e-mail address: wrong passwords. Many clients can guess together, so
   * this counts across all of them. A stranger can lock an address with it
   * for the rest of the day; setting a new password unlocks it, which the
   * limits on mail keep rare.
   */
  readonly failures: AttemptLimiter

  constructor(clock?: () => number) {
    this.tries = new AttemptLimiter({ minute: 5, hour: 30 }, clock)
    this.signUps = new AttemptLimiter({ hour: 5, day: 10 }, clock)
    this.resets = new AttemptLimiter({ hour: 5, day: 10 }, clock)
    this.failures = new AttemptLimiter({ hour: 100, day: 100 }, clock)
  }
}
