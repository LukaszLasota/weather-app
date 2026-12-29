import { Logger } from '@nestjs/common'
import {
  type AccountSettings,
  type Language,
  type PushSettings,
  type PushTarget,
  type SavedPlace,
  accountDataSchema,
  accountSettingsSchema,
  pushSettingsSchema
} from '@weatherhub/shared'
import { and, eq, isNull, ne, or } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { query, retried } from '../auth/account-query.js'
import { AccountsUnavailableError, NotSignedInError } from '../auth/auth-errors.js'
import { accountData, pushTargets } from '../db/schema.js'
import { type ToldWarning, toldWarningsSchema } from './warning-news.js'

type Transaction = Parameters<Parameters<MySql2Database['transaction']>[0]>[0]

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
  /** Null: those of a new visitor. */
  units: AccountSettings | null
  told: ToldWarning[]
  /** The day of its last look at the weather of tomorrow, "2026-12-30". */
  weatherFor: string | null
}

const chosenSchema = z.object({
  settings: pushSettingsSchema.nullable(),
  places: accountDataSchema.shape.places,
  // Not worth a message that does not come.
  units: accountSettingsSchema.nullable().catch(null)
})

/**
 * Which devices get notifications, one row for each session that does; also
 * for one that has ended by itself, after a long absence.
 */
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
          settings: accountData.notifications,
          units: accountData.settings
        })
        .from(pushTargets)
        .innerJoin(accountData, eq(accountData.userId, pushTargets.userId))
    )
    return rows.flatMap(({ target, ...saved }) => {
      const chosen = chosenSchema.safeParse(saved)
      // One person's data must not keep the others without notifications.
      if (!chosen.success) this.logger.error('Could not read what an account has chosen')
      const told = toldWarningsSchema.parse(target.told ?? [])
      const { weatherFor } = target
      return chosen.success ? [{ ...stored(target), ...chosen.data, told, weatherFor }] : []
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

  /** Whether nobody has looked at this day for this device yet; then nobody else will. */
  async claimWeather(id: string, day: string): Promise<boolean> {
    const [{ affectedRows }] = await query(() =>
      this.db
        .update(pushTargets)
        .set({ weatherFor: day })
        .where(
          and(
            eq(pushTargets.id, id),
            or(isNull(pushTargets.weatherFor), ne(pushTargets.weatherFor, day))
          )
        )
    )
    return affectedRows === 1
  }

  /** The message did not go out: it can be tried again. */
  async releaseWeather(id: string, day: string): Promise<void> {
    await query(() =>
      this.db
        .update(pushTargets)
        .set({ weatherFor: null })
        .where(and(eq(pushTargets.id, id), eq(pushTargets.weatherFor, day)))
    )
  }

  /**
   * In place of what this session had. A browser has one address, whoever is
   * signed in to it: another session that had this one gets no more either.
   */
  async save(userId: string, sessionId: string, lang: Language, target: PushTarget): Promise<void> {
    const address = addressOf(target)
    const { endpointHash } = address
    const row = { id: randomUUID(), userId, sessionId, ...address, lang }
    await this.changing(async (tx) => {
      await tx
        .delete(pushTargets)
        .where(or(eq(pushTargets.sessionId, sessionId), eq(pushTargets.endpointHash, endpointHash)))
      await tx.insert(pushTargets).values({ ...row, createdAt: this.clock() })
    })
  }

  /** Several statements as one, for a session that may end meanwhile. */
  private async changing(change: (tx: Transaction) => Promise<void>): Promise<void> {
    try {
      await retried(() => query(() => this.db.transaction(change)))
    } catch (error) {
      // Signed out, here or from another device, since the session was checked.
      if (error instanceof AccountsUnavailableError && error.code === 'ER_NO_REFERENCED_ROW_2')
        throw new NotSignedInError()
      throw error
    }
  }

  /**
   * Puts right what a browser is subscribed to when its person is back. They
   * may have been away for so long that their session ended: the
   * notifications went on, and now belong to the new one. Or the browser has
   * changed its address. Whoever else had this browser gets no more there.
   * Turned off, or signed out, they stay off.
   */
  async resume(userId: string, sessionId: string, target: PushTarget): Promise<void> {
    const address = addressOf(target)
    const known = or(
      eq(pushTargets.sessionId, sessionId),
      eq(pushTargets.endpointHash, address.endpointHash)
    )
    // Most visits change nothing, and then nothing has to be locked.
    const found = await query(() => this.db.select().from(pushTargets).where(known))
    if (found.every((row) => row.sessionId === sessionId && isAt(row, address))) return
    await this.changing(async (tx) => {
      const rows = await tx.select().from(pushTargets).where(known).for('update')
      const here = rows.find((row) => row.endpointHash === address.endpointHash)
      const kept = here?.userId === userId ? here : rows.find((row) => row.sessionId === sessionId)
      for (const { id } of rows)
        if (id !== kept?.id) await tx.delete(pushTargets).where(eq(pushTargets.id, id))
      if (kept)
        await tx
          .update(pushTargets)
          .set({ sessionId, ...address })
          .where(eq(pushTargets.id, kept.id))
    })
  }

  /** A browser has another address now. Nothing happens when we do not know the one before. */
  async move(before: string, target: PushTarget): Promise<void> {
    const address = addressOf(target)
    const old = eq(pushTargets.endpointHash, hashOf(before))
    await this.changing(async (tx) => {
      const [row] = await tx.select().from(pushTargets).where(old).for('update')
      if (!row || row.endpointHash === address.endpointHash) return
      await tx.delete(pushTargets).where(eq(pushTargets.endpointHash, address.endpointHash))
      await tx.update(pushTargets).set(address).where(eq(pushTargets.id, row.id))
    })
  }

  /** Also succeeds when there is nothing to remove. */
  async remove(sessionId: string): Promise<void> {
    await query(() => this.db.delete(pushTargets).where(eq(pushTargets.sessionId, sessionId)))
  }

  /** Someone else is signed in to this browser now: whoever had notifications there gets no more. */
  async endOthers(userId: string, { endpoint }: PushTarget): Promise<void> {
    const there = eq(pushTargets.endpointHash, hashOf(endpoint))
    await query(() => this.db.delete(pushTargets).where(and(there, ne(pushTargets.userId, userId))))
  }

  /** Lets go of an address that no longer works; not of one the device has given since. */
  async drop({ id, target }: Pick<StoredTarget, 'id' | 'target'>): Promise<void> {
    const same = eq(pushTargets.endpointHash, hashOf(target.endpoint))
    await query(() => this.db.delete(pushTargets).where(and(eq(pushTargets.id, id), same)))
  }
}

const hashOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex')
const addressOf = ({ endpoint, keys }: PushTarget) => ({
  endpoint,
  endpointHash: hashOf(endpoint),
  p256dh: keys.p256dh,
  auth: keys.auth
})
const isAt = (row: ReturnType<typeof addressOf>, { endpointHash, ...keys }: typeof row) =>
  row.endpointHash === endpointHash && row.p256dh === keys.p256dh && row.auth === keys.auth

function stored(row: typeof pushTargets.$inferSelect): StoredTarget {
  const { id, lang, endpoint, p256dh, auth } = row
  return { id, lang, target: { endpoint, keys: { p256dh, auth } } }
}
