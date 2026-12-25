import { Logger } from '@nestjs/common'
import { createHash } from 'node:crypto'
import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isLeakedPassword } from './leaked-passwords.js'

const PASSWORD = 'kawa z mlekiem'
const HASH = createHash('sha1').update(PASSWORD).digest('hex').toUpperCase()
const REST = HASH.slice(5)
const OTHER = 'F'.repeat(35)

const fetchStub = vi.fn<typeof fetch>()
const answer = (body: string, init?: ResponseInit) =>
  fetchStub.mockImplementation(() => Promise.resolve(new Response(body, init)))
let warn: MockInstance<Logger['warn']>
beforeEach(() => {
  vi.stubGlobal('fetch', fetchStub)
  warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  fetchStub.mockReset()
})

describe('isLeakedPassword', () => {
  it('finds a password on the list', async () => {
    answer(`${OTHER}:12\r\n${REST}:3\r\n`)
    expect(await isLeakedPassword(PASSWORD)).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })

  it('sends five characters of the hash and nothing else', async () => {
    answer(`${OTHER}:12`)
    expect(await isLeakedPassword(PASSWORD)).toBe(false)
    expect(fetchStub).toHaveBeenCalledOnce()
    const [url, init] = fetchStub.mock.calls[0]!
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${HASH.slice(0, 5)}`)
    expect(init?.headers).toEqual({
      'add-padding': 'true',
      'user-agent': 'password check of a weather site'
    })
    expect(init?.body).toBeUndefined()
    expect(init?.redirect).toBe('error')
  })

  it('looks for the form in which the password is stored', async () => {
    const stored = 'zażółć gęślą jaźń'
    const hash = createHash('sha1').update(stored).digest('hex').toUpperCase()
    answer(`${hash.slice(5)}:3`)
    const typed = stored.normalize('NFD')
    expect(typed).not.toBe(stored)
    expect(await isLeakedPassword(typed)).toBe(true)
  })

  it('does not take padding for a leak', async () => {
    answer(`${OTHER}:12\r\n${REST}:0`)
    expect(await isLeakedPassword(PASSWORD)).toBe(false)
  })

  it.each([
    ['an error', 'Too busy', { status: 503 }],
    ['a page', '<!doctype html>', {}],
    ['nothing', '', {}],
    ['too much', `${REST}:3\r\n${`${OTHER}:1\r\n`.repeat(14_000)}`, {}]
  ])('lets the password pass on %s, and says so in the log', async (_, body, init) => {
    answer(body, init)
    expect(await isLeakedPassword(PASSWORD)).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('stops waiting for an answer, and keeps the hash out of the log', async () => {
    fetchStub.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error))
        })
    )
    expect(await isLeakedPassword(PASSWORD, 20)).toBe(false)
    expect(String(warn.mock.calls[0])).toContain('timeout')
    expect(String(warn.mock.calls[0])).not.toContain(HASH.slice(0, 5))
  })
})
