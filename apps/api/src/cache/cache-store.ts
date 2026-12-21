/** One cached value with its timestamps. */
export interface StoredEntry {
  value: unknown
  fetchedAt: Date
  /** Served as fresh until then. */
  freshUntil: Date
  /** Served as stale (with a background refresh) until then; never after. */
  staleUntil: Date
}

/**
 * Where cached values live. `key` is the logical key (`forecast:v1:50.1:19.9`);
 * an implementation may hash it. Errors from the storage itself are thrown as
 * StorageUnavailableError. The database implementation is DbCacheStore; a
 * Redis one could replace it (docs/operations.md "Scaling").
 */
export interface CacheStore {
  get(key: string): Promise<StoredEntry | undefined>
  set(key: string, entry: StoredEntry): Promise<void>
  /** Deletes up to `limit` entries past their `staleUntil`; returns how many. */
  deleteExpired(now: Date, limit: number): Promise<number>
}

/** Injection token for the CacheStore. */
export const CACHE_STORE = Symbol('CACHE_STORE')
