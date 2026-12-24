import { REMEMBERED_SAVES, accountDataSchema, accountExportSchema } from '@weatherhub/shared'
import type {
  Account,
  AccountData,
  AccountExport,
  AccountSave,
  AccountSaved
} from '@weatherhub/shared'
import { and, eq, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { accountData, authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { withStorageTimeout } from '../db/storage-timeout.js'
import { AccountsUnavailableError, NotSignedInError, VersionConflictError } from './auth-errors.js'

/**
 * How long deleting an account may take. Past the limit the database would
 * still finish it, and the person would be told that it failed.
 */
const REMOVE_TIMEOUT_MS = 10_000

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
    if (!row) return { accountId, version: 0, places: [], settings: null, saves: [] }
    const { version, places, settings, saves } = row
    return accountDataSchema.parse({ accountId, version, places, settings, saves })
  }

  /**
   * Saves over the version named in `save`, and over no other: the check and
   * the write are one statement, so of two devices saving at once one is
   * told of the conflict and gets what the other saved.
   */
  async write(save: AccountSave): Promise<AccountSaved> {
    const written = save.version === 0 ? await this.insert(save) : await this.update(save)
    if (!written) throw new VersionConflictError(await this.read(save.accountId))
    return { version: save.version + 1 }
  }

  private async insert({ accountId, saveId, places, settings }: AccountSave): Promise<boolean> {
    const row = { version: 1, places, settings, saves: [saveId], updatedAt: this.clock() }
    try {
      await query(() => this.db.insert(accountData).values({ userId: accountId, ...row }))
      return true
    } catch (error) {
      const code = error instanceof AccountsUnavailableError ? error.code : undefined
      if (code === 'ER_DUP_ENTRY') return false
      // The account was deleted since the session was checked.
      if (code === 'ER_NO_REFERENCED_ROW_2') throw new NotSignedInError()
      throw error
    }
  }

  private async update(save: AccountSave): Promise<boolean> {
    const { accountId, version, saveId, places, settings } = save
    const longer = sql`JSON_ARRAY_INSERT(${accountData.saves}, '$[0]', ${saveId})`
    const saves = sql`JSON_REMOVE(${longer}, ${`$[${REMEMBERED_SAVES}]`})`
    const [result] = await query(() =>
      this.db
        .update(accountData)
        .set({ version: version + 1, places, settings, saves, updatedAt: this.clock() })
        .where(and(eq(accountData.userId, accountId), eq(accountData.version, version)))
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
    await query(
      () =>
        this.db.transaction(async (tx) => {
          // Password resets name the person in the value only, without a key.
          await tx.delete(authVerifications).where(eq(authVerifications.value, accountId))
          await tx.delete(users).where(eq(users.id, accountId))
        }),
      REMOVE_TIMEOUT_MS
    )
  }
}

/** A query with a time limit, whose failure says that accounts are unavailable. */
async function query<T>(run: () => Promise<T>, timeoutMs?: number): Promise<T> {
  try {
    return await withStorageTimeout(run, timeoutMs)
  } catch (error) {
    throw error instanceof StorageUnavailableError
      ? new AccountsUnavailableError(error.code)
      : error
  }
}
