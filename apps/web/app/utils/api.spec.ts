import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiFailure, apiGet } from './api'

/** An error response from our API (the shape of its exception filter). */
function failing(status: number, error: string, retryAfter?: string) {
  return () =>
    new Response(JSON.stringify({ statusCode: status, error, message: error }), {
      status,
      headers: {
        'content-type': 'application/json',
        ...(retryAfter === undefined ? {} : { 'retry-after': retryAfter })
      }
    })
}

/** A handler that never answers. */
const never = () => new Promise<never>(() => {})

async function failureOf(promise: Promise<unknown>): Promise<ApiFailure> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  )
  expect(error).toBeInstanceOf(ApiFailure)
  return error as ApiFailure
}

afterEach(() => vi.useRealTimers())

describe('apiGet', () => {
  it('returns the body and sends the query', async () => {
    let url = ''
    registerEndpoint('/api/test/echo', (event: { path?: string; url?: URL }) => {
      url = String(event.url ?? event.path)
      return { ok: true }
    })
    await expect(apiGet('/api/test/echo', { q: 'Kraków', n: 2 })).resolves.toEqual({ ok: true })
    expect(decodeURIComponent(url)).toContain('/api/test/echo?q=Kraków&n=2')
  })

  it('maps 503 budget_exhausted to unavailable, with Retry-After', async () => {
    registerEndpoint('/api/test/budget', failing(503, 'budget_exhausted', '120'))
    const failure = await failureOf(apiGet('/api/test/budget', {}))
    expect(failure.kind).toBe('unavailable')
    expect(failure.retryAfterSeconds).toBe(120)
  })

  it('maps 429 to rate_limited and reads Retry-After in seconds', async () => {
    registerEndpoint('/api/test/limit', failing(429, 'Too Many Requests', '30'))
    const failure = await failureOf(apiGet('/api/test/limit', {}))
    expect(failure.kind).toBe('rate_limited')
    expect(failure.retryAfterSeconds).toBe(30)
  })

  it('reads Retry-After as an HTTP date too', async () => {
    const inAMinute = new Date(Date.now() + 60_000).toUTCString()
    registerEndpoint('/api/test/limit-date', failing(429, 'too_many_new_places', inAMinute))
    const failure = await failureOf(apiGet('/api/test/limit-date', {}))
    expect(failure.retryAfterSeconds).toBeGreaterThan(50)
    expect(failure.retryAfterSeconds).toBeLessThanOrEqual(60)
  })

  it.each([
    [502, 'source_error', 'unavailable'],
    [404, 'place_not_found', 'not_found'],
    [400, 'Bad Request', 'invalid'],
    [500, 'Internal Server Error', 'unknown'],
    [418, "I'm a teapot", 'unknown']
  ])('maps %i %s to %s', async (status, error, kind) => {
    registerEndpoint(`/api/test/s${status}`, failing(status, error))
    const failure = await failureOf(apiGet(`/api/test/s${status}`, {}))
    expect(failure.kind).toBe(kind)
    expect(failure.retryAfterSeconds).toBeNull()
  })

  it('gives up after 10 s as a network failure', async () => {
    vi.useFakeTimers()
    registerEndpoint('/api/test/slow', never)
    const result = failureOf(apiGet('/api/test/slow', {}))
    await vi.advanceTimersByTimeAsync(10_000)
    expect((await result).kind).toBe('network')
  })

  it("passes the caller's abort through unchanged", async () => {
    registerEndpoint('/api/test/abort', never)
    const controller = new AbortController()
    const result = apiGet('/api/test/abort', {}, controller.signal).catch((e: unknown) => e)
    controller.abort()
    const error = (await result) as Error
    expect(error).not.toBeInstanceOf(ApiFailure)
    expect(error.name).toBe('AbortError')
  })

  it('does not call at all with a signal that is already aborted', async () => {
    let called = false
    registerEndpoint('/api/test/pre-abort', () => {
      called = true
      return { ok: true }
    })
    const controller = new AbortController()
    controller.abort()
    const error = (await apiGet('/api/test/pre-abort', {}, controller.signal).catch(
      (e: unknown) => e
    )) as Error
    expect(error.name).toBe('AbortError')
    expect(called).toBe(false)
  })
})
