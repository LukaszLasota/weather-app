import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/mysql2'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { createPool } from 'mysql2/promise'
import type { Pool } from 'mysql2/promise'
import { DbHealth } from './db-health.js'

/** Injection token for the Drizzle database (`MySql2Database`). */
export const DRIZZLE = Symbol('DRIZZLE')
const POOL = Symbol('POOL')

/**
 * Connection pool and Drizzle instance. The pool connects lazily, so the API
 * starts (and reports itself degraded) while the database is down.
 */
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}

  static forRoot(databaseUrl: string): DynamicModule {
    return {
      module: DatabaseModule,
      // Every feature module (cache, budget) uses the same pool.
      global: true,
      providers: [
        {
          provide: POOL,
          // A few connections are plenty on shared hosting. connectTimeout
          // bounds only connecting and the handshake, not a stalled query.
          // mysql2 asks for utf8mb4 with utf8mb4_unicode_ci by default; this
          // keeps the connection on the collation of the database (DDEV, CI
          // and production: utf8mb4_general_ci).
          useFactory: () =>
            createPool({
              uri: databaseUrl,
              charset: 'UTF8MB4_GENERAL_CI',
              connectionLimit: 5,
              connectTimeout: 2000
            })
        },
        {
          provide: DRIZZLE,
          inject: [POOL],
          useFactory: (pool: Pool) => drizzle({ client: pool })
        },
        {
          provide: DbHealth,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new DbHealth(() => db.execute(sql`SELECT 1`))
        }
      ],
      exports: [DRIZZLE, DbHealth]
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
  }
}
