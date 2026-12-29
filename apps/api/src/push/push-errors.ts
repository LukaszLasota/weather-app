/** The site sends no notifications: the keys for it are not set. */
export class PushUnavailableError extends Error {
  constructor() {
    super('Notifications are off')
    this.name = 'PushUnavailableError'
  }
}

/** This device gets no notifications: not turned on, or its browser has given the address up. */
export class PushOffError extends Error {
  constructor() {
    super('No notifications on this device')
    this.name = 'PushOffError'
  }
}

/** The browser no longer takes messages at this address: the push service said so. */
export class PushGoneError extends Error {
  constructor() {
    super('The address is gone')
    this.name = 'PushGoneError'
  }
}

/** A push service did not take a message. */
export class PushFailedError extends Error {
  constructor(
    readonly service: string,
    /** For the log: "HTTP 403 BadJwtToken", "TimeoutError", "ENOTFOUND". Never the address or an answer in full. */
    readonly why: string
  ) {
    super('The push service did not take the message')
    this.name = 'PushFailedError'
  }
}
