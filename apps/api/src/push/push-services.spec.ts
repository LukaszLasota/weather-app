import { describe, expect, it } from 'vitest'
import { pushServiceOf } from './push-services.js'

describe('pushServiceOf', () => {
  it.each([
    ['https://fcm.googleapis.com/fcm/send/abc', 'fcm.googleapis.com'],
    ['https://jmt17.google.com/fcm/send/abc', 'jmt17.google.com'],
    ['https://updates.push.services.mozilla.com/wpush/v2/abc', 'updates.push.services.mozilla.com'],
    ['https://web.push.apple.com/abc', 'web.push.apple.com'],
    ['https://wns2-par02p.notify.windows.com/w/?token=abc', 'wns2-par02p.notify.windows.com']
  ])('knows %s', (endpoint, service) => {
    expect(pushServiceOf(endpoint)).toBe(service)
  })

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://someone@fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com.example.com/abc',
    'https://notfcm.googleapis.com/abc',
    'https://evilpush.apple.com/abc',
    'https://push.apple.com.example.com/',
    'https://127.0.0.1/abc',
    'https://localhost/abc',
    'https://[::1]/abc',
    'nonsense'
  ])('refuses %s', (endpoint) => {
    expect(pushServiceOf(endpoint)).toBeNull()
  })
})
