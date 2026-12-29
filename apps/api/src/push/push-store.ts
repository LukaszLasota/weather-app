import type { Language, PushTarget } from '@weatherhub/shared'
import { eq, or } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createHash, randomUUID } from 'node:crypto'
import { query, retried } from '../auth/account-query.js'
import { AccountsUnavailableError, NotSignedInError } from '../auth/auth-errors.js'
import { pushTargets } from '../db/schema.js'

/** A browser that gets notifications. */
export interface StoredTarget {
  id: string
  lang: Language
  target: PushTarget
}

/** Which devices get notifications, one row for each session that does. */
export class PushStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async of(sessionId: string): Promise<StoredTarget | null> {
    const [row] = await query(() =>
      this.db.select().from(pushTargets).where(eq(pushTargets.sessionId, sessionId))
    )
    if (!row) return null
    const { id, lang, endpoint, p256dh, auth } = row
    return { id, lang, target: { endpoint, keys: { p256dh, auth } } }
  }

  /**
   * In place of what this session had. A browser has one address, whoever is
   * signed in to it: another session that had this one gets no more either.
   */
  async save(userId: string, sessionId: string, lang: Language, target: PushTarget): Promise<void> {
    const { endpoint, keys } = target
    const endpointHash = createHash('sha256').update(endpoint).digest('hex')
    const row = { id: randomUUID(), userId, sessionId, endpoint, endpointHash, ...keys, lang }
    try {
      await retried(() =>
        query(() =>
          this.db.transaction(async (tx) => {
            await tx
              .delete(pushTargets)
              .where(
                or(eq(pushTargets.sessionId, sessionId), eq(pushTargets.endpointHash, endpointHash))
              )
            await tx.insert(pushTargets).values({ ...row, createdAt: this.clock() })
          })
        )
      )
    } catch (error) {
      // Signed out, here or from another device, since the session was checked.
      if (error instanceof AccountsUnavailableError && error.code === 'ER_NO_REFERENCED_ROW_2')
        throw new NotSignedInError()
      throw error
    }
  }

  /** Also succeeds when there is nothing to remove. */
  async remove(sessionId: string): Promise<void> {
    await query(() => this.db.delete(pushTargets).where(eq(pushTargets.sessionId, sessionId)))
  }

  /** Lets go of an address that no longer works; not of one the device has sent since. */
  async drop(id: string): Promise<void> {
    await query(() => this.db.delete(pushTargets).where(eq(pushTargets.id, id)))
  }
}
