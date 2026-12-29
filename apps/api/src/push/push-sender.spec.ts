import { createPublicKey, verify } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pushConfig, subscribed } from '../../test/push.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import { testMessage } from './push-messages.js'
import { type PushSender, SIGNATURE_USED_MS, createPushSender } from './push-sender.js'

const config = pushConfig()
/** New for each test: it keeps the signatures. */
let send: PushSender
const message = testMessage('pl', config.origin)
const options = { ttlSeconds: 300, urgency: 'high' } as const

const fetched = vi.fn<typeof fetch>()
beforeEach(() => {
  send = createPushSender(config)
  fetched.mockReset().mockResolvedValue(new Response(null, { status: 201 }))
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => vi.unstubAllGlobals())

const sent = () => {
  const [address, init] = fetched.mock.calls[0]!
  return { address, init: init!, headers: new Headers(init!.headers) }
}

describe('the push sender', () => {
  it('sends what only that browser can read', async () => {
    const browser = subscribed()
    await send(browser.target, message, options)
    const { address, init, headers } = sent()
    expect(address).toBe(browser.target.endpoint)
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' })
    expect(headers.get('content-encoding')).toBe('aes128gcm')
    expect(headers.get('ttl')).toBe('300')
    expect(headers.get('urgency')).toBe('high')
    // `fetch` counts it: with two of them the request would fail.
    expect(headers.has('content-length')).toBe(false)
    expect(browser.open(init.body as Uint8Array)).toEqual(message)
    expect(() => subscribed().open(init.body as Uint8Array)).toThrow()
  })

  it('signs in to the push service as this site, for a day at most', async () => {
    await send(subscribed('https://web.push.apple.com/abc').target, message, options)
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(sent().headers.get('authorization')!)!
    expect(key).toBe(config.publicKey)
    const [head, claims, signature] = token!.split('.') as [string, string, string]
    const read = JSON.parse(Buffer.from(claims, 'base64url').toString()) as Record<string, unknown>
    expect(read).toMatchObject({ aud: 'https://web.push.apple.com', sub: config.subject })
    const seconds = Number(read.exp) - Date.now() / 1000
    expect(seconds).toBeGreaterThan(0)
    expect(seconds).toBeLessThanOrEqual(24 * 3600)
    const point = Buffer.from(config.publicKey, 'base64url')
    const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((n) => n.toString('base64url'))
    const publicKey = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: x!, y: y! },
      format: 'jwk'
    })
    expect(
      verify(
        'sha256',
        Buffer.from(`${head}.${claims}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url')
      )
    ).toBe(true)
  })

  it('signs in with one signature for an hour, to each push service with its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const signedIn = async (address: string) => {
        await send(subscribed(address).target, message, options)
        return new Headers(fetched.mock.lastCall![1]!.headers).get('authorization')
      }
      const apple = await signedIn('https://web.push.apple.com/abc')
      vi.advanceTimersByTime(SIGNATURE_USED_MS - 1000)
      expect(await signedIn('https://web.push.apple.com/def')).toBe(apple)
      expect(await signedIn('https://fcm.googleapis.com/fcm/send/abc')).not.toBe(apple)
      vi.advanceTimersByTime(1000)
      expect(await signedIn('https://web.push.apple.com/abc')).not.toBe(apple)
    } finally {
      vi.useRealTimers()
    }
  })

  it('forgets the signatures it can no longer use', async () => {
    const made = vi.spyOn(Map.prototype, 'delete')
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await send(subscribed('https://a.push.apple.com/abc').target, message, options)
      vi.advanceTimersByTime(SIGNATURE_USED_MS)
      await send(subscribed('https://b.push.apple.com/abc').target, message, options)
      expect(made.mock.calls.flat()).toContain('https://a.push.apple.com')
      expect(made.mock.calls.flat()).not.toContain('https://b.push.apple.com')
    } finally {
      vi.useRealTimers()
      made.mockRestore()
    }
  })

  it.each([404, 410])('says that the address is gone after a %i', async (status) => {
    fetched.mockResolvedValue(new Response('gone', { status }))
    await expect(send(subscribed().target, message, options)).rejects.toThrow(PushGoneError)
  })

  it.each([
    [new Response('{"reason":"BadJwtToken"}', { status: 403 }), 'HTTP 403 BadJwtToken'],
    [new Response('{"reason":"see https://x.y/?t=1"}', { status: 400 }), 'HTTP 400'],
    [new Response('no', { status: 500 }), 'HTTP 500'],
    [new Response('x'.repeat(5000), { status: 429 }), 'HTTP 429'],
    // Followed, it could lead anywhere.
    [new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }), 'HTTP 302']
  ])('tells why a message was not taken, without the address', async (answer, why) => {
    fetched.mockResolvedValue(answer)
    const failed: unknown = await send(subscribed().target, message, options).catch(
      (e: unknown) => e
    )
    expect(failed).toBeInstanceOf(PushFailedError)
    expect(failed).toMatchObject({ service: 'fcm.googleapis.com', why })
  })

  const noHost = Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' })
  it.each([
    ['TimeoutError', new DOMException('Timed out', 'TimeoutError')],
    ['ENOTFOUND', new TypeError('fetch failed', { cause: noHost })]
  ])('fails with %s when the push service does not answer', async (why, error) => {
    fetched.mockRejectedValue(error)
    await expect(send(subscribed().target, message, options)).rejects.toMatchObject({
      name: 'PushFailedError',
      why
    })
  })

  it('asks no other server, whatever the address says', async () => {
    const { target } = subscribed('https://127.0.0.1/abc')
    await expect(send(target, message, options)).rejects.toThrow(PushFailedError)
    expect(fetched).not.toHaveBeenCalled()
  })
})
