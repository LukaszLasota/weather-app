import type { AccountOptions } from '@weatherhub/shared'
import { type AccountMail, composeMail } from './account-mail.js'
import { MailLimitedError } from './auth-errors.js'
import { logAuth } from './auth-log.js'
import type { MailLimits, MailPurpose } from './mail-limits.js'
import type { MailSender } from './mail-sender.js'

/** How long a failed mail is taken as a sign that the next one fails too. */
const FAILING_MS = 60 * 60_000

/** The mails of accounts, within their limits. */
export class AccountMailer {
  private limitedUntil = 0
  private failingUntil = 0

  constructor(
    private readonly send: MailSender,
    private readonly limits: MailLimits,
    private readonly origin: string,
    private readonly clock: () => number = () => Date.now()
  ) {}

  /** What is known without asking anyone. Never about one address. */
  get state(): AccountOptions['mail'] {
    const now = this.clock()
    if (now < this.limitedUntil) return 'limited'
    return now < this.failingUntil ? 'failing' : 'ok'
  }

  /**
   * Throws when no mail of this kind can go to anyone. Ask before looking for
   * the address, so that the answer says nothing about it.
   */
  async assertOpen(purpose: MailPurpose): Promise<void> {
    const until = await this.limits.fullUntil(purpose)
    if (!until) return
    // The two kinds have room again at different times.
    this.limitedUntil = Math.max(this.limitedUntil, until.getTime())
    throw new MailLimitedError(until)
  }

  /** Counts one mail to the address; false, and nothing to send, when it has had enough. */
  reserve(email: string, purpose: MailPurpose): Promise<boolean> {
    return this.limits.reserve(email, purpose)
  }

  /**
   * Sends without holding up the answer to the person, which must not depend
   * on this one mail. A failure goes to the log.
   *
   * After a sign-up it goes to `state` too, for an hour: that mail is sent
   * whether the address has an account or not. The mails about a new password go
   * only to an account, and anyone can read `state`, so they must not change it.
   */
  post(mail: AccountMail): void {
    const toAnyone = mail.kind === 'confirm' || mail.kind === 'exists'
    this.send(composeMail(mail, this.origin)).then(
      () => {
        if (toAnyone) this.failingUntil = 0
      },
      (error: unknown) => {
        if (toAnyone) this.failingUntil = this.clock() + FAILING_MS
        logAuth('error', `A mail was not sent (${mail.kind})`, error)
      }
    )
  }
}
