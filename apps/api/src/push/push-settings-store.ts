import {
  type PushSettings,
  accountDataSchema,
  firstPushSettings,
  pushSettingsSchema
} from '@weatherhub/shared'
import { and, eq, isNull } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { query } from '../auth/account-query.js'
import { AccountsUnavailableError, NotSignedInError } from '../auth/auth-errors.js'
import { accountData } from '../db/schema.js'

/** What the notifications of an account are about: a column of its data that no other save touches. */
export class PushSettingsStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /** Null until they are first turned on or chosen. */
  async of(userId: string): Promise<PushSettings | null> {
    const [row] = await query(() =>
      this.db
        .select({ settings: accountData.notifications })
        .from(accountData)
        .where(eq(accountData.userId, userId))
    )
    return pushSettingsSchema.nullable().parse(row?.settings ?? null)
  }

  /**
   * Writes down what they start with, unless someone has chosen already: from
   * then on a place saved later is not among them until it is ticked. Without
   * a place there is nothing to write down yet.
   */
  async start(userId: string): Promise<void> {
    const mine = and(eq(accountData.userId, userId), isNull(accountData.notifications))
    const [row] = await query(() =>
      this.db.select({ places: accountData.places }).from(accountData).where(mine)
    )
    const places = accountDataSchema.shape.places.parse(row?.places ?? [])
    if (places.length === 0) return
    const notifications = firstPushSettings(places)
    await query(() => this.db.update(accountData).set({ notifications }).where(mine))
  }

  /** The last save counts, whichever device it comes from. */
  async save(userId: string, notifications: PushSettings): Promise<void> {
    // Version 0: the account itself has saved nothing yet.
    const row = { userId, version: 0, places: [], saves: [], updatedAt: this.clock() }
    try {
      await query(() =>
        this.db
          .insert(accountData)
          .values({ ...row, notifications })
          .onDuplicateKeyUpdate({ set: { notifications } })
      )
    } catch (error) {
      // The account was deleted since the session was checked.
      if (error instanceof AccountsUnavailableError && error.code === 'ER_NO_REFERENCED_ROW_2')
        throw new NotSignedInError()
      throw error
    }
  }
}
