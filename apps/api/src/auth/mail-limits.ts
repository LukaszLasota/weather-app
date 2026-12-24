import { desc, eq, gt, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createHmac } from 'node:crypto'
import { accountMails } from '../db/schema.js'
import { query, retried } from './account-query.js'
import { Gate } from './gate.js'

/**
 * `account` is for signing up. `reset`, for a new password, has limits of its
 * own: it is the way out for someone locked out by a stranger. `again` is
 * another link for a sign-up that waits. It goes only to an address we know,
 * so counted with the sign-ups it would tell the next one that there is one.
 */
export type MailPurpose = 'account' | 'again' | 'reset'

/** To one address, for each purpose. */
export const MAILS_PER_HOUR = 3
export const MAILS_PER_DAY = 5
/** To everyone; the host allows at least 1,000. */
export const ALL_MAILS_PER_DAY = 100
/** Of these for signing up, and for links sent again; the rest is always left for new passwords. */
export const ACCOUNT_MAILS_PER_DAY = 60
export const AGAIN_MAILS_PER_DAY = 20

/** More than so many mails waiting to be counted means that the database hangs. */
const MAX_WAITING = 20
const HOUR = 60 * 60_000
const DAY = 24 * HOUR

/**
 * Counts the mails of the last 24 hours in the database, so a deployment does
 * not start the counts anew. A row holds no address, only an HMAC of it.
 */
export class MailLimits {
  /** Two at once would lock each other out in the database, and one would have to go again. */
  private readonly oneByOne = new Gate(1, MAX_WAITING)

  constructor(
    private readonly db: MySql2Database,
    private readonly secret: string,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /** When the mail of everyone has room again, or null when it has now. */
  async fullUntil(purpose: MailPurpose): Promise<Date | null> {
    const rows = await query(() =>
      this.db
        .select({ purpose: accountMails.purpose, at: accountMails.reservedAt })
        .from(accountMails)
        .where(gt(accountMails.reservedAt, this.before(DAY)))
        .orderBy(desc(accountMails.reservedAt))
    )
    // There is room once the oldest of the last so many is a day old.
    const ends = [rows[ALL_MAILS_PER_DAY - 1]]
    if (purpose === 'account')
      ends.push(rows.filter((row) => row.purpose === 'account')[ACCOUNT_MAILS_PER_DAY - 1])
    const times = ends.flatMap((row) => (row ? [row.at.getTime() + DAY] : []))
    return times.length > 0 ? new Date(Math.max(...times)) : null
  }

  /**
   * Counts one mail to `email`, unless a limit is reached: false then. The
   * check and the write are one statement, so of many requests at once no
   * more get through than one after another would.
   */
  async reserve(email: string, purpose: MailPurpose): Promise<boolean> {
    const hash = this.hashOf(email)
    const { addressHash, purpose: purposeOf, reservedAt } = accountMails
    const time = (value: Date) => sql.param(value, reservedAt)
    const own = sql`${addressHash} = ${hash} AND ${purposeOf} = ${purpose}`
    const insert = () =>
      query(() =>
        this.db.execute(sql`
          INSERT INTO ${accountMails} (address_hash, purpose, reserved_at)
          SELECT ${hash}, ${purpose}, ${time(this.clock())} FROM (
            SELECT
              COUNT(*) AS everyone,
              COUNT(CASE WHEN ${purposeOf} = 'account' THEN 1 END) AS accounts,
              COUNT(CASE WHEN ${purposeOf} = 'again' THEN 1 END) AS agains,
              COUNT(CASE WHEN ${own} THEN 1 END) AS own_day,
              COUNT(CASE WHEN ${own} AND ${reservedAt} > ${time(this.before(HOUR))} THEN 1 END) AS own_hour
            FROM ${accountMails}
            WHERE ${reservedAt} > ${time(this.before(DAY))}
          ) AS sent
          WHERE everyone < ${ALL_MAILS_PER_DAY}
            AND (${purpose} <> 'account' OR accounts < ${ACCOUNT_MAILS_PER_DAY})
            AND (${purpose} <> 'again' OR agains < ${AGAIN_MAILS_PER_DAY})
            AND own_day < ${MAILS_PER_DAY}
            AND own_hour < ${MAILS_PER_HOUR}`)
      )
    // Again, because another process can be at it too, during a deployment.
    const [result] = await this.oneByOne.run(() => retried(insert))
    return (result as { affectedRows: number }).affectedRows === 1
  }

  /**
   * Forgets whom the mails to `email` went to, within the transaction that
   * deletes the account. They still count for everyone: opening and deleting
   * accounts must not make room for more mail.
   */
  async forget(tx: Pick<MySql2Database, 'update'>, email: string): Promise<void> {
    await tx
      .update(accountMails)
      .set({ addressHash: '' })
      .where(eq(accountMails.addressHash, this.hashOf(email)))
  }

  /** What `name+shop@…` gets lands in the inbox of `name@…`, so the two count together. */
  private hashOf(email: string): string {
    const inbox = email.toLowerCase().replace(/(?<=^[^+@]+)\+[^@]*(?=@)/, '')
    return createHmac('sha256', this.secret).update(`mail:${inbox}`).digest('hex')
  }

  private before(ms: number): Date {
    return new Date(this.clock().getTime() - ms)
  }
}
