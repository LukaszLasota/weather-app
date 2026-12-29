import { describe, expect, it } from 'vitest'
import { pushOnSchema, pushTargetSchema } from './push.js'

const target = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc:def',
  keys: { p256dh: 'B'.repeat(87), auth: '_-'.repeat(11) }
}

describe('pushTargetSchema', () => {
  it('takes what a browser gives, but for the time it ends', () => {
    expect(pushTargetSchema.parse({ ...target, expirationTime: null })).toEqual(target)
  })

  it.each([
    ['an address without https', { ...target, endpoint: 'http://fcm.googleapis.com/x' }],
    ['no address', { ...target, endpoint: 'x' }],
    ['a very long address', { ...target, endpoint: `https://a.example/${'x'.repeat(1100)}` }],
    ['a short key', { ...target, keys: { ...target.keys, p256dh: 'B' } }],
    ['another way to write a key', { ...target, keys: { ...target.keys, auth: '+/'.repeat(11) } }],
    ['no keys', { endpoint: target.endpoint }]
  ])('refuses %s', (_, value) => {
    expect(pushTargetSchema.safeParse(value).success).toBe(false)
  })
})

describe('pushOnSchema', () => {
  it('needs the account and a language we write in', () => {
    const on = { accountId: 'a', lang: 'pl', target }
    expect(pushOnSchema.parse(on)).toEqual(on)
    expect(pushOnSchema.safeParse({ ...on, lang: 'de' }).success).toBe(false)
    expect(pushOnSchema.safeParse({ lang: 'pl', target }).success).toBe(false)
  })
})
