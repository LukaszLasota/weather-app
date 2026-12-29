import { Logger } from '@nestjs/common'
import {
  type Language,
  type PushSettings,
  type PushTarget,
  type SavedPlace,
  accountDataSchema,
  pushSettingsSchema
} from '@weatherhub/shared'
import { and, eq, ne, or } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { query, retried } from '../auth/account-query.js'
import { AccountsUnavailableError, NotSignedInError } from '../auth/auth-errors.js'
import { accountData, pushTargets } from '../db/schema.js'
import { type ToldWarning, toldWarningsSchema } from './warning-news.js'

/** A browser that gets notifications. */
export interface StoredTarget {
  id: string
  lang: Language
  target: PushTarget
}

/** The same, with what its person chose and what it has been told of. */
export interface Recipient extends StoredTarget {
  /** Null: not chosen yet. */
  settings: PushSettings | null
  places: SavedPlace[]
  told: ToldWarning[]
}

const chosenSchema = z.object({
  settings: pushSettingsSchema.nullable(),
  places: accountDataSchema.shape.places
})

/** Which devices get notifications, one row for each session that does. */
export class PushStore {
  private readonly logger = new Logger(PushStore.name)

  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async of(sessionId: string): Promise<StoredTarget | null> {
    const [row] = await query(() =>
      this.db.select().from(pushTargets).where(eq(pushTargets.sessionId, sessionId))
    )
    if (!row) return null
    return stored(row)
  }

  /** Whether another device of the person gets them. */
  async elsewhere(userId: string, sessionId: string): Promise<boolean> {
    const rows = await query(() =>
      this.db
        .select({ id: pushTargets.id })
        .from(pushTargets)
        .where(and(eq(pushTargets.userId, userId), ne(pushTargets.sessionId, sessionId)))
        .limit(1)
    )
    return rows.length > 0
  }

  /** Every device, but for those of people who have never saved a place. */
  async recipients(): Promise<Recipient[]> {
    const rows = await query(() =>
      this.db
        .select({
          target: pushTargets,
          places: accountData.places,
          settings: accountData.notifications
        })
        .from(pushTargets)
        .innerJoin(accountData, eq(accountData.userId, pushTargets.userId))
    )
    return rows.flatMap(({ target, ...saved }) => {
      const chosen = chosenSchema.safeParse(saved)
      // One person's data must not keep the others without notifications.
      if (!chosen.success) this.logger.error('Could not read what an account has chosen')
      const told = toldWarningsSchema.parse(target.told ?? [])
      return chosen.success ? [{ ...stored(target), ...chosen.data, told }] : []
    })
  }

  /**
   * Changes what a device has been told of, with nobody else doing so
   * meanwhile: during a deployment two processes send. Null when the device
   * gets no notifications any more.
   */
  async tell<T extends { told: ToldWarning[] }>(
    id: string,
    change: (told: ToldWarning[]) => T
  ): Promise<T | null> {
    return retried(() =>
      query(() =>
        this.db.transaction(async (tx) => {
          const [row] = await tx
            .select({ told: pushTargets.told })
            .from(pushTargets)
            .where(eq(pushTargets.id, id))
            .for('update')
          if (!row) return null
          const result = change(toldWarningsSchema.parse(row.told ?? []))
          await tx.update(pushTargets).set({ told: result.told }).where(eq(pushTargets.id, id))
          return result
        })
      )
    )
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

function stored(row: typeof pushTargets.$inferSelect): StoredTarget {
  const { id, lang, endpoint, p256dh, auth } = row
  return { id, lang, target: { endpoint, keys: { p256dh, auth } } }
}
