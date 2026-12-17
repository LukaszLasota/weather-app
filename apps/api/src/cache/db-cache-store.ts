import { createHash } from 'node:crypto'
import { eq, lt } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { cacheEntries } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import type { CacheStore, StoredEntry } from './cache-store.js'

/**
 * The cache in the `cache_entries` table. Rows are found by the sha256 of the
 * logical key: the database collation ignores case and accents, so the key
 * itself would make "kraków" and "krakow" one row.
 */
export class DbCacheStore implements CacheStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS
  ) {}

  async get(key: string): Promise<StoredEntry | undefined> {
    const [row] = await withStorageTimeout(
      () =>
        this.db
          .select({
            value: cacheEntries.value,
            fetchedAt: cacheEntries.fetchedAt,
            freshUntil: cacheEntries.freshUntil,
            staleUntil: cacheEntries.staleUntil
          })
          .from(cacheEntries)
          .where(eq(cacheEntries.keyHash, hashKey(key)))
          .limit(1),
      this.timeoutMs
    )
    // mysql2 parses the JSON column itself (MariaDB marks it as JSON in the
    // column metadata), also on MariaDB 10.6 where it is LONGTEXT.
    return row
  }

  async set(key: string, entry: StoredEntry): Promise<void> {
    const row = {
      // Only for reading the table by hand; the hash is the key.
      cacheKey: key.slice(0, 255),
      value: entry.value,
      fetchedAt: entry.fetchedAt,
      freshUntil: entry.freshUntil,
      staleUntil: entry.staleUntil
    }
    await withStorageTimeout(
      () =>
        this.db
          .insert(cacheEntries)
          .values({ keyHash: hashKey(key), ...row })
          .onDuplicateKeyUpdate({ set: row }),
      this.timeoutMs
    )
  }

  async deleteExpired(now: Date, limit: number): Promise<number> {
    const [result] = await withStorageTimeout(
      () => this.db.delete(cacheEntries).where(lt(cacheEntries.staleUntil, now)).limit(limit),
      this.timeoutMs
    )
    return result.affectedRows
  }
}

function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex')
}
