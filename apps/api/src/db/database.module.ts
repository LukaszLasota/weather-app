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
      providers: [
        {
          provide: POOL,
          // A few connections are plenty on shared hosting. The limits keep a
          // stalled database from piling up waiting requests.
          useFactory: () =>
            createPool({
              uri: databaseUrl,
              connectionLimit: 5,
              connectTimeout: 2000,
              queueLimit: 20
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
