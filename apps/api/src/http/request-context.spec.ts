import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, expect, it } from 'vitest'
import type { CacheOutcome } from '../observability/metrics.service.js'
import { currentRequest, noteCacheOutcome, requestContextMiddleware } from './request-context.js'

/** Runs `notes` in a fresh request context and returns the outcome it kept. */
function kept(notes: CacheOutcome[]): CacheOutcome | undefined {
  const req = { socket: { remoteAddress: '127.0.0.1' }, headers: {} } as IncomingMessage
  let result: CacheOutcome | undefined
  requestContextMiddleware(req, {} as ServerResponse, () => {
    for (const outcome of notes) noteCacheOutcome(outcome)
    result = currentRequest()?.cache
  })
  return result
}

describe('noteCacheOutcome', () => {
  it.each<[CacheOutcome[], CacheOutcome | undefined]>([
    [[], undefined],
    [['hit'], 'hit'],
    [['hit', 'stale'], 'stale'],
    [['stale', 'hit'], 'stale'],
    [['miss', 'stale'], 'miss'],
    [['refused', 'miss'], 'refused'],
    [['hit', 'error', 'refused'], 'error']
  ])('keeps the worse of %j', (notes, expected) => {
    expect(kept(notes)).toBe(expected)
  })

  it('does nothing outside a request', () => {
    expect(() => noteCacheOutcome('hit')).not.toThrow()
    expect(currentRequest()).toBeUndefined()
  })
})
