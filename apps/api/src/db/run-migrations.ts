import type { MySql2Database } from 'drizzle-orm/mysql2'
import { migrate } from 'drizzle-orm/mysql2/migrator'

/**
 * Applies the migrations in `migrationsFolder` that the database has not seen
 * yet (drizzle records them in `__drizzle_migrations`).
 */
export async function runMigrations(db: MySql2Database, migrationsFolder: string): Promise<void> {
  await migrate(db, { migrationsFolder })
}
