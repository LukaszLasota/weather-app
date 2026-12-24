import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logAuth } from './auth-log.js'

afterEach(() => vi.restoreAllMocks())

describe('logAuth', () => {
  it('keeps addresses, tokens and query parameters out of the log', () => {
    const lines: unknown[] = []
    vi.spyOn(Logger.prototype, 'error').mockImplementation((line: unknown) => void lines.push(line))
    const failed = Object.assign(new Error('Failed query: select 1\nparams: jan@example.com'), {
      cause: { code: 'ECONNREFUSED' }
    })
    logAuth('error', 'User jan@example.com not found, token abcdefghijklmnopqrstuvwxyz012345')
    logAuth('error', failed.message, failed)
    // Better Auth passes an error in place of the message now and then.
    logAuth('error', failed)
    logAuth('error', undefined)
    logAuth('error', 'GET /x?email=jan%40example.com')
    expect(lines).toEqual([
      'User <address> not found, token <value>',
      'Failed query: select 1 (ECONNREFUSED)',
      'Error (ECONNREFUSED)',
      'Error',
      'GET <address>'
    ])
  })
})
