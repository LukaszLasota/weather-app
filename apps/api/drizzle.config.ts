import { defineConfig } from 'drizzle-kit'

// `pnpm db:generate` writes a migration for each schema change. Generation
// needs no database; the API applies the migrations itself (dist/migrate.js).
export default defineConfig({
  dialect: 'mysql',
  schema: './src/db/schema.ts',
  out: './drizzle'
})
