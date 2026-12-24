import { accountDataSchema, accountExportSchema } from '@weatherhub/shared'
import type { Account, AccountData, AccountExport } from '@weatherhub/shared'
import { and, eq } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { accountData, authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { withStorageTimeout } from '../db/storage-timeout.js'
import { AccountsUnavailableError, NotSignedInError, VersionConflictError } from './auth-errors.js'

/** What we keep for a person besides signing in: places and settings, the export, the end of it all. */
export class AccountStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /** Version 0 and nothing in it for an account that has not saved anything yet. */
  async read(accountId: string): Promise<AccountData> {
    const [row] = await query(() =>
      this.db.select().from(accountData).where(eq(accountData.userId, accountId))
    )
    if (!row) return { accountId, version: 0, places: [], settings: null }
    const { version, places, settings } = row
    return accountDataSchema.parse({ accountId, version, places, settings })
  }

  /**
   * Saves over the version named in `data`, and over no other: the check and
   * the write are one statement, so of two devices saving at once one is
   * told of the conflict and gets what the other saved.
   */
  async write({ accountId, version, places, settings }: AccountData): Promise<AccountData> {
    const next = { version: version + 1, places, settings, updatedAt: this.clock() }
    const written =
      version === 0 ? await this.insert(accountId, next) : await this.update(accountId, next)
    if (!written) throw new VersionConflictError(await this.read(accountId))
    return { accountId, version: next.version, places, settings }
  }

  private async insert(
    userId: string,
    row: Omit<typeof accountData.$inferInsert, 'userId'>
  ): Promise<boolean> {
    try {
      await query(() => this.db.insert(accountData).values({ userId, ...row }))
      return true
    } catch (error) {
      const code = error instanceof AccountsUnavailableError ? error.code : undefined
      if (code === 'ER_DUP_ENTRY') return false
      // The account was deleted since the session was checked.
      if (code === 'ER_NO_REFERENCED_ROW_2') throw new NotSignedInError()
      throw error
    }
  }

  private async update(
    userId: string,
    row: Omit<typeof accountData.$inferInsert, 'userId'>
  ): Promise<boolean> {
    const [result] = await query(() =>
      this.db
        .update(accountData)
        .set(row)
        .where(and(eq(accountData.userId, userId), eq(accountData.version, row.version - 1)))
    )
    return result.affectedRows === 1
  }

  /** Everything we keep about a person, for them to take away. */
  async exportOf(account: Account): Promise<AccountExport> {
    const [{ places, settings }, methods, signedIn] = await Promise.all([
      this.read(account.id),
      query(() =>
        this.db
          .select({
            method: authAccounts.providerId,
            accountId: authAccounts.accountId,
            addedAt: authAccounts.createdAt
          })
          .from(authAccounts)
          .where(eq(authAccounts.userId, account.id))
      ),
      query(() =>
        this.db
          .select({ signedInAt: sessions.createdAt, expiresAt: sessions.expiresAt })
          .from(sessions)
          .where(eq(sessions.userId, account.id))
      )
    ])
    return accountExportSchema.parse({
      exportedAt: this.clock().toISOString(),
      account,
      signInMethods: methods.map(({ method, accountId, addedAt }) => ({
        ...(method === 'credential'
          ? { method: 'password', providerAccountId: null }
          : { method, providerAccountId: accountId }),
        addedAt: addedAt.toISOString()
      })),
      sessions: signedIn.map(({ signedInAt, expiresAt }) => ({
        signedInAt: signedInAt.toISOString(),
        expiresAt: expiresAt.toISOString()
      })),
      places,
      settings
    })
  }

  /** Deletes the person; the foreign keys take the sessions, the ways to sign in and the data along. */
  async remove(accountId: string): Promise<void> {
    await query(() =>
      this.db.transaction(async (tx) => {
        // Password resets name the person in the value only, without a key.
        await tx.delete(authVerifications).where(eq(authVerifications.value, accountId))
        await tx.delete(users).where(eq(users.id, accountId))
      })
    )
  }
}

/** A query with the usual time limit, whose failure says that accounts are unavailable. */
async function query<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await withStorageTimeout(run)
  } catch (error) {
    throw error instanceof StorageUnavailableError
      ? new AccountsUnavailableError(error.code)
      : error
  }
}
