import { Logger } from '@nestjs/common'
import type { SignInProvider } from '@weatherhub/shared'
import { and, eq, ne } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { errorCode } from '../db/error-code.js'
import { authAccounts, userAvatars, users } from '../db/schema.js'
import { query } from './account-query.js'
import { type Avatar, fetchAvatar } from './fetch-avatar.js'

/** The route of the photo, kept in `users.image`: our own address, never the provider's. */
export const AVATAR_PATH = '/api/account/avatar'

/** A person's photo at Google or GitHub. */
export interface Picture {
  userId: string
  provider: SignInProvider
  url: string
}

/** Our own small copies of people's photos. */
export class AvatarStore {
  private readonly logger = new Logger(AvatarStore.name)

  constructor(
    private readonly db: MySql2Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async read(accountId: string): Promise<Avatar | null> {
    const [row] = await query(() =>
      this.db
        .select({ type: userAvatars.type, content: userAvatars.content })
        .from(userAvatars)
        .where(eq(userAvatars.userId, accountId))
    )
    return row ?? null
  }

  /**
   * Copies the photo again, as it may have changed. The first provider with
   * one keeps the place, so the photo does not change with the button used.
   * Never throws: signing in does not depend on a photo.
   */
  async refresh({ userId, provider, url }: Picture): Promise<void> {
    try {
      if (await query(() => hasOther(this.db, userId, provider))) return
      const row = {
        providerId: provider,
        ...(await fetchAvatar(provider, url)),
        updatedAt: this.clock()
      }
      await query(() =>
        this.db.transaction(async (tx) => {
          // The same lock as in AccountStore.removeProvider. If that came
          // first, the photo would stay with nothing left to remove it.
          await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
          const [linked] = await tx
            .select({ id: authAccounts.id })
            .from(authAccounts)
            .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, provider)))
          // Asked again under the lock: a copy from the other one may have come first.
          if (!linked || (await hasOther(tx, userId, provider))) return
          await tx
            .insert(userAvatars)
            .values({ userId, ...row })
            .onDuplicateKeyUpdate({ set: row })
          await tx.update(users).set({ image: AVATAR_PATH }).where(eq(users.id, userId))
        })
      )
    } catch (error) {
      const reason = errorCode(error) ?? (error instanceof Error ? error.message : 'unknown')
      this.logger.warn(`No photo from ${provider} (${reason})`)
    }
  }
}

/** Whether the person has a photo from another provider. */
async function hasOther(
  db: Pick<MySql2Database, 'select'>,
  userId: string,
  provider: SignInProvider
): Promise<boolean> {
  const [other] = await db
    .select({ provider: userAvatars.providerId })
    .from(userAvatars)
    .where(and(eq(userAvatars.userId, userId), ne(userAvatars.providerId, provider)))
  return other !== undefined
}
