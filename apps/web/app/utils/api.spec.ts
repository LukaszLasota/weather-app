import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sentTo } from '../../test/account-fixture'
import { ApiFailure, apiGet, apiSend, orKept } from './api'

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

  it('gives what the browser kept only along with a failure', async () => {
    const headers = { 'content-type': 'application/json', 'x-kept-at': '1' }
    registerEndpoint('/api/test/kept', () => new Response('{"value":1}', { status: 504, headers }))
    const failure = await failureOf(apiGet('/api/test/kept', {}))
    expect(failure.kind).toBe('network')
    expect(failure.kept).toEqual({ value: 1 })
    await expect(orKept(apiGet('/api/test/kept', {}))).resolves.toEqual({ value: 1 })
    const other = await failureOf(orKept(Promise.reject(new ApiFailure('network'))))
    expect(other.kept).toBeNull()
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

  it('waits longer for an answer that is known to take its time', async () => {
    vi.useFakeTimers()
    registerEndpoint('/api/test/slow-send', { method: 'POST', handler: never })
    const settled = vi.fn()
    const result = failureOf(apiSend('POST', '/api/test/slow-send', { timeoutMs: 30_000 }))
    void result.then(settled)
    await vi.advanceTimersByTimeAsync(29_000)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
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

describe('apiSend', () => {
  it('sends JSON, and gives nothing for an empty answer', async () => {
    let sent = ''
    registerEndpoint('/api/test/send', {
      method: 'PUT',
      handler: async (event) => {
        sent = await sentTo(event)
        return new Response(null, { status: 204 })
      }
    })
    const body = { lang: 'pl' }
    await expect(apiSend('PUT', '/api/test/send', { body })).resolves.toBeUndefined()
    expect(sent).toBe('{"lang":"pl"}')
  })

  it('keeps the code our API gives an error', async () => {
    registerEndpoint('/api/test/out', { method: 'POST', handler: failing(401, 'not_signed_in') })
    const failure = await failureOf(apiSend('POST', '/api/test/out'))
    expect(failure).toMatchObject({ kind: 'unknown', code: 'not_signed_in' })
  })

  it.each([
    [403, 'blocked'],
    [406, 'blocked'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [503, 'unavailable']
  ])('tells a %i from the host, not our API: %s', async (status, kind) => {
    const page = () =>
      new Response('<h1>Forbidden</h1>', { status, headers: { 'content-type': 'text/html' } })
    registerEndpoint(`/api/test/host${status}`, { method: 'POST', handler: page })
    const failure = await failureOf(apiSend('POST', `/api/test/host${status}`))
    expect(failure).toMatchObject({ kind, code: null })
  })
})
