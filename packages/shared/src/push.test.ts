import { describe, expect, it } from 'vitest'
import { pushSettingsChangeSchema, pushSettingsSchema } from './push-settings.js'
import { firstPushSettings } from './push-start.js'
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

describe('pushSettingsSchema', () => {
  it('takes what notifications start with, also without a place', () => {
    const first = firstPushSettings([{ id: 3094802 }, { id: 768409 }])
    expect(first).toEqual({ places: [3094802, 768409], warnings: 1, weather: [] })
    expect(pushSettingsSchema.parse(first)).toEqual(first)
    expect(pushSettingsSchema.parse(firstPushSettings([])).places).toEqual([])
  })

  it('changes nothing that is left out of a change', () => {
    expect(pushSettingsChangeSchema.parse({ warnings: null })).toStrictEqual({ warnings: null })
    expect(pushSettingsChangeSchema.safeParse({ weather: ['snow'] }).success).toBe(false)
  })

  it('reads what was saved before there was any weather', () => {
    const settings = { places: [1], warnings: null }
    expect(pushSettingsSchema.parse(settings)).toEqual({ ...settings, weather: [] })
  })

  it.each([
    ['a place twice', { places: [1, 1], warnings: 1 }],
    [
      'more places than a list holds',
      { places: Array.from({ length: 21 }, (_, i) => i + 1), warnings: 1 }
    ],
    ['a place that is none', { places: [0], warnings: 1 }],
    ['a level that is none', { places: [1], warnings: 4 }],
    ['no word on warnings', { places: [1] }],
    ['a kind of weather twice', { places: [1], warnings: 1, weather: ['heat', 'heat'] }],
    ['weather that is none', { places: [1], warnings: 1, weather: ['fog'] }]
  ])('refuses %s', (_, value) => {
    expect(pushSettingsSchema.safeParse(value).success).toBe(false)
  })
})
