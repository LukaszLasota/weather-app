// Checks the drizzle migrations in a folder (default: apps/api/drizzle) for
// two mistakes drizzle-kit does not catch:
// - a `when` that is not newer than the previous entry's: drizzle's migrator
//   applies only migrations newer than the last applied one, so it would skip
//   that migration and still report success;
// - DDL without IF NOT EXISTS: MariaDB DDL is not transactional, so a run that
//   stops halfway must be repeatable (MariaDB accepts IF NOT EXISTS on CREATE
//   TABLE, CREATE INDEX and ADD COLUMN; MySQL does not on the last two).
//
// Usage: node scripts/ci/check-migrations.mjs [migrations-folder]
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const NOT_REPEATABLE = [
  /\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/i,
  /\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\b)/i,
  // drizzle-kit writes `ADD \`name\`` without COLUMN; other ADD clauses
  // (an index, a key, a constraint) are not columns.
  /\bADD\s+(?:COLUMN\s+)?(?!\s|IF\s+NOT\s+EXISTS\b|COLUMN\b|CONSTRAINT\b|CHECK\b|(?:UNIQUE|PRIMARY|FOREIGN|FULLTEXT|SPATIAL)\b|INDEX\b|KEY\b|PARTITION\b)/i
]

/**
 * Problems in a journal (`meta/_journal.json`, parsed) and its migrations
 * (`readSql(tag)` returns `<tag>.sql`), one line each.
 */
export function migrationProblems(journal, readSql) {
  const problems = []
  let previous = -Infinity
  for (const { tag, when } of journal.entries) {
    if (!(when > previous)) problems.push(`${tag}: "when" is not newer than the previous migration`)
    previous = when
    readSql(tag)
      .split('--> statement-breakpoint')
      .forEach((statement, index) => {
        // Comments may say "add"; they are not DDL.
        const ddl = statement.replace(/--[^\n]*/g, '')
        if (NOT_REPEATABLE.some((pattern) => pattern.test(ddl)))
          problems.push(`${tag}: statement ${index + 1} needs IF NOT EXISTS`)
      })
  }
  return problems
}

if (import.meta.main) {
  const folder = resolve(
    process.argv[2] ?? fileURLToPath(new URL('../../apps/api/drizzle', import.meta.url))
  )
  const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8'))
  const problems = migrationProblems(journal, (tag) =>
    readFileSync(join(folder, `${tag}.sql`), 'utf8')
  )
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exit(1)
  console.log(`check-migrations: ${journal.entries.length} migration(s) ok`)
}
