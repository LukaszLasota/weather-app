import { and, eq, lt, notExists } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { accountMails, authVerifications, pushTargets, sessions, users } from '../db/schema.js'
import { withStorageTimeout } from '../db/storage-timeout.js'

const DAY = 24 * 60 * 60_000
/** How long a sign-up waits for its address to be confirmed. */
export const WAITING_DAYS = 7
/** Of each kind in one run; the rest waits for the next hour. */
const ROWS_PER_RUN = 1000

/** Deletes what has run out, so that nobody's data stays longer than it is of use. */
export class AccountCleanup {
  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => number = () => Date.now()
  ) {}

  async run(): Promise<void> {
    const now = this.clock()
    const before = (days: number) => new Date(now - days * DAY)
    const waitedTooLong = and(
      eq(users.emailVerified, false),
      lt(users.createdAt, before(WAITING_DAYS))
    )
    // Nobody is signed in with it any more, but the notifications of a device
    // go on when its person has not been here for long: see PushStore.resume.
    const notified = this.db
      .select({ id: pushTargets.id })
      .from(pushTargets)
      .where(eq(pushTargets.sessionId, sessions.id))
    const signedOut = and(lt(sessions.expiresAt, before(0)), notExists(notified))
    const deletions = [
      () => this.db.delete(sessions).where(signedOut),
      () => this.db.delete(authVerifications).where(lt(authVerifications.expiresAt, before(0))),
      () => this.db.delete(accountMails).where(lt(accountMails.reservedAt, before(1))),
      () => this.db.delete(users).where(waitedTooLong)
    ]
    for (const deletion of deletions)
      await withStorageTimeout(() => deletion().limit(ROWS_PER_RUN).execute())
  }
}
