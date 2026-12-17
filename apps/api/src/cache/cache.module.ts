import { Module } from '@nestjs/common'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE } from '../db/database.module.js'
import { CACHE_STORE, type CacheStore } from './cache-store.js'
import { CachedFetcher } from './cached-fetcher.js'
import { DbCacheStore } from './db-cache-store.js'

/** The cache: CACHE_STORE (in the database) and the CachedFetcher over it. */
@Module({
  providers: [
    {
      provide: CACHE_STORE,
      inject: [DRIZZLE],
      useFactory: (db: MySql2Database): CacheStore => new DbCacheStore(db)
    },
    {
      provide: CachedFetcher,
      inject: [CACHE_STORE],
      useFactory: (store: CacheStore) => new CachedFetcher(store)
    }
  ],
  exports: [CACHE_STORE, CachedFetcher]
})
export class CacheModule {}
