import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { migrationProblems } from './check-migrations.mjs'

const journal = (...entries) => ({ entries: entries.map(([tag, when]) => ({ tag, when })) })
const sql = (files) => (tag) => files[tag]

test('accepts repeatable migrations in order', () => {
  const files = {
    '0000_a':
      'CREATE TABLE IF NOT EXISTS `a` (`id` int);\n--> statement-breakpoint\nCREATE INDEX IF NOT EXISTS `a_idx` ON `a` (`id`);',
    '0001_b': 'ALTER TABLE `a` ADD COLUMN IF NOT EXISTS `b` int;'
  }
  assert.deepEqual(migrationProblems(journal(['0000_a', 1], ['0001_b', 2]), sql(files)), [])
})

test('reports a migration that is not newer than the previous one', () => {
  const files = { '0000_a': '', '0001_b': '' }
  assert.deepEqual(migrationProblems(journal(['0000_a', 5], ['0001_b', 5]), sql(files)), [
    '0001_b: "when" is not newer than the previous migration'
  ])
})

test('reports each statement without IF NOT EXISTS', () => {
  const files = {
    '0000_a': [
      'CREATE TABLE `a` (`id` int);',
      'CREATE UNIQUE INDEX `a_idx` ON `a` (`id`);',
      'ALTER TABLE `a` ADD COLUMN `b` int;',
      'CREATE TABLE IF NOT EXISTS `c` (`id` int);',
      'ALTER TABLE `a` ADD `d` int DEFAULT 0 NOT NULL;',
      'ALTER TABLE `a` ADD CONSTRAINT `a_fk` FOREIGN KEY (`d`) REFERENCES `c`(`id`);',
      'ALTER TABLE `a` ADD INDEX `a_d_idx` (`d`);',
      'ALTER TABLE `a` ADD COLUMN IF NOT EXISTS `e` int;',
      '-- add the column later\nALTER TABLE `a` ADD COLUMN\n  IF NOT EXISTS `f` int;',
      'ALTER TABLE `a` ADD CHECK (`d` > 0);'
    ].join('\n--> statement-breakpoint\n')
  }
  assert.deepEqual(migrationProblems(journal(['0000_a', 1]), sql(files)), [
    '0000_a: statement 1 needs IF NOT EXISTS',
    '0000_a: statement 2 needs IF NOT EXISTS',
    '0000_a: statement 3 needs IF NOT EXISTS',
    '0000_a: statement 5 needs IF NOT EXISTS'
  ])
})

test('passes on the API migrations', () => {
  const script = fileURLToPath(new URL('./check-migrations.mjs', import.meta.url))
  assert.match(execFileSync(process.execPath, [script], { encoding: 'utf8' }), /ok/)
})
