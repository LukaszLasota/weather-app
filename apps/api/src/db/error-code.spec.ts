import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import { errorCode } from './error-code.js'

describe('errorCode', () => {
  it.each([
    ['a plain error code', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), 'ECONNREFUSED'],
    [
      'a code wrapped by drizzle',
      new DrizzleQueryError('select 1', [], Object.assign(new Error('x'), { code: 'ER_X' })),
      'ER_X'
    ],
    ['the outer code first', { code: 'OUTER', cause: { code: 'INNER' } }, 'OUTER'],
    ['no code', new Error('connect user@host'), undefined],
    ['a code that is not an identifier', { code: 'user@host' }, undefined],
    ['a non-error value', 'user@host', undefined]
  ])('handles %s', (_name, error, code) => {
    expect(errorCode(error)).toBe(code)
  })
})
