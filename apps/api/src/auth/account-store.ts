import { REMEMBERED_SAVES, accountDataSchema, accountExportSchema } from '@weatherhub/shared'
import type {
  Account,
  AccountData,
  AccountExport,
  AccountSave,
  AccountSaved,
  SignInMethods,
  SignInProvider
} from '@weatherhub/shared'
import { and, eq, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import {
  accountData,
  authAccounts,
  authVerifications,
  sessions,
  userAvatars,
  users
} from '../db/schema.js'
import { query } from './account-query.js'
import {
  AccountsUnavailableError,
  LastSignInMethodError,
  NotSignedInError,
  VersionConflictError
} from './auth-errors.js'
import type { AvatarStore } from './avatar-store.js'
import type { MailLimits } from './mail-limits.js'

type Method = SignInMethods['methods'][number]['method']

/**
 * How long deleting an account may take. Past the limit the database would
 * still finish it, and the person would be told that it failed.
 */
const REMOVE_TIMEOUT_MS = 10_000

/** What we keep for a person: places, settings, dashboard, ways to sign in, the export, the end of it all. */
export class AccountStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly avatars: AvatarStore,
    private readonly mailLimits: MailLimits,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /** Version 0 and nothing in it for an account that has not saved anything yet. */
  async read(accountId: string): Promise<AccountData> {
    const [row] = await query(() =>
      this.db.select().from(accountData).where(eq(accountData.userId, accountId))
    )
    if (!row)
      return { accountId, version: 0, places: [], settings: null, dashboard: null, saves: [] }
    const { version, places, settings, dashboard, saves } = row
    return accountDataSchema.parse({ accountId, version, places, settings, dashboard, saves })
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

  private async insert(save: AccountSave): Promise<boolean> {
    const { accountId: userId, saveId, places, settings, dashboard } = save
    const row = { version: 1, places, settings, dashboard, saves: [saveId] }
    try {
      await query(() =>
        this.db.insert(accountData).values({ userId, ...row, updatedAt: this.clock() })
      )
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
    // Without a dashboard in the save, `set` leaves the column alone.
    const { accountId, version, saveId, places, settings, dashboard } = save
    const longer = sql`JSON_ARRAY_INSERT(${accountData.saves}, '$[0]', ${saveId})`
    const saves = sql`JSON_REMOVE(${longer}, ${`$[${REMEMBERED_SAVES}]`})`
    const [result] = await query(() =>
      this.db
        .update(accountData)
        .set({
          version: version + 1,
          places,
          settings,
          dashboard,
          saves,
          updatedAt: this.clock()
        })
        .where(and(eq(accountData.userId, accountId), eq(accountData.version, version)))
    )
    return result.affectedRows === 1
  }

  async signInMethods(accountId: string): Promise<SignInMethods> {
    const methods = await this.methodRows(accountId)
    return { methods: methods.map(({ method, addedAt }) => ({ method, addedAt })) }
  }

  /**
   * Removes a provider and the photo that came from it, but never the last
   * way to sign in that works now (`usable`). Succeeds for one that is not
   * there.
   */
  async removeProvider(
    accountId: string,
    provider: SignInProvider,
    usable: Record<Method, boolean>
  ): Promise<void> {
    const removed = await query(() =>
      this.db.transaction(async (tx) => {
        // One removal at a time: two at once would each count on the other's
        // method. New methods wait too: their foreign key needs this row.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, accountId)).for('update')
        const methods = await tx
          .select({ provider: authAccounts.providerId })
          .from(authAccounts)
          .where(eq(authAccounts.userId, accountId))
        if (methods.every((method) => method.provider !== provider)) return true
        const others = methods.filter((method) => method.provider !== provider)
        if (!others.some((method) => usable[methodOf(method.provider)])) return false
        await tx
          .delete(authAccounts)
          .where(and(eq(authAccounts.userId, accountId), eq(authAccounts.providerId, provider)))
        const [photo] = await tx
          .delete(userAvatars)
          .where(and(eq(userAvatars.userId, accountId), eq(userAvatars.providerId, provider)))
        if (photo.affectedRows > 0)
          await tx.update(users).set({ image: null }).where(eq(users.id, accountId))
        return true
      })
    )
    if (!removed) throw new LastSignInMethodError()
  }

  private async methodRows(accountId: string) {
    const rows = await query(() =>
      this.db
        .select({
          provider: authAccounts.providerId,
          accountId: authAccounts.accountId,
          addedAt: authAccounts.createdAt
        })
        .from(authAccounts)
        .where(eq(authAccounts.userId, accountId))
        .orderBy(authAccounts.createdAt)
    )
    return rows.map(({ provider, accountId: providerAccountId, addedAt }) => ({
      method: methodOf(provider),
      providerAccountId: provider === 'credential' ? null : providerAccountId,
      addedAt: addedAt.toISOString()
    }))
  }

  /** Everything we keep about a person, for them to take away. */
  async exportOf(account: Account): Promise<AccountExport> {
    const [{ places, settings, dashboard }, signInMethods, photo, signedIn] = await Promise.all([
      this.read(account.id),
      this.methodRows(account.id),
      this.avatars.read(account.id),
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
      photo: photo && `data:${photo.type};base64,${photo.content.toString('base64')}`,
      signInMethods,
      sessions: signedIn.map(({ signedInAt, expiresAt }) => ({
        signedInAt: signedInAt.toISOString(),
        expiresAt: expiresAt.toISOString()
      })),
      places,
      settings,
      dashboard
    })
  }

  /** Deletes the person; the foreign keys take the sessions, the ways to sign in and the data along. */
  async remove(accountId: string): Promise<void> {
    await query(
      () =>
        this.db.transaction(async (tx) => {
          // Password resets name the person in the value only, without a key.
          await tx.delete(authVerifications).where(eq(authVerifications.value, accountId))
          const [person] = await tx
            .select({ email: users.email })
            .from(users)
            .where(eq(users.id, accountId))
          if (person) await this.mailLimits.forget(tx, person.email)
          await tx.delete(users).where(eq(users.id, accountId))
        }),
      REMOVE_TIMEOUT_MS
    )
  }
}

/** Better Auth's name for a password is `credential`. */
function methodOf(providerId: string): Method {
  return providerId === 'credential' ? 'password' : (providerId as SignInProvider)
}
