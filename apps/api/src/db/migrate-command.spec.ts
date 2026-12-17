import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import { failureCode, migrateCommand } from './migrate-command.js'

const env = { DATABASE_URL: 'mysql://user:secret@db.example:3306/weatherhub' }

describe('migrateCommand', () => {
  it('passes DATABASE_URL to the migration and reports success', async () => {
    const seen: string[] = []
    const result = await migrateCommand(env, (url) => {
      seen.push(url)
      return Promise.resolve()
    })
    expect(seen).toEqual([env.DATABASE_URL])
    expect(result).toEqual({ exitCode: 0, line: 'migrate: done' })
  })

  it('prints only the code of a wrapped mysql2 error', async () => {
    const cause = Object.assign(
      new Error("Access denied for user 'weatherhub'@'db.example' (using password: YES)"),
      { code: 'ER_ACCESS_DENIED_ERROR' }
    )
    const result = await migrateCommand(env, () =>
      Promise.reject(new DrizzleQueryError('select 1', [], cause))
    )
    expect(result).toEqual({ exitCode: 1, line: 'migrate: failed (ER_ACCESS_DENIED_ERROR)' })
    expect(result.line).not.toMatch(/weatherhub|db\.example|secret/)
  })

  it('names a missing DATABASE_URL without running anything', async () => {
    let ran = false
    const result = await migrateCommand({}, () => {
      ran = true
      return Promise.resolve()
    })
    expect(ran).toBe(false)
    expect(result).toEqual({
      exitCode: 1,
      line: 'migrate: failed (config: DATABASE_URL is not set)'
    })
  })

  it('gives up after the timeout', async () => {
    const result = await migrateCommand(env, () => new Promise(() => {}), 20)
    expect(result).toEqual({ exitCode: 1, line: 'migrate: failed (timeout)' })
  })
})

describe('failureCode', () => {
  it.each([
    ['a plain error code', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), 'ECONNREFUSED'],
    ['no code', new Error('connect user@host'), 'unknown'],
    ['a code that is not an identifier', { code: 'user@host' }, 'unknown'],
    ['a non-error value', 'user@host', 'unknown'],
    ['a cause without a code', { cause: new Error('x'), code: 'ER_X' }, 'ER_X']
  ])('handles %s', (_name, err, code) => {
    expect(failureCode(err)).toBe(code)
  })
})
