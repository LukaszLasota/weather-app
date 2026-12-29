import { describe, expect, it } from 'vitest'
import { authConfig } from '../../test/accounts.js'
import { keyPair } from '../../test/push.js'
import type { AuthSetup } from '../auth/auth-config.js'
import { loadPushSetup } from './push-config.js'

const { publicKey, privateKey } = keyPair()
const env = { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey }
const accounts: AuthSetup = { state: 'on', config: authConfig }

describe('loadPushSetup', () => {
  it('is off without keys', () => {
    expect(loadPushSetup({}, accounts)).toEqual({ state: 'off' })
    expect(loadPushSetup({ VAPID_PUBLIC_KEY: ' ', VAPID_PRIVATE_KEY: '' }, accounts)).toEqual({
      state: 'off'
    })
  })

  it('is on with a pair of keys, and names this site as the sender', () => {
    expect(loadPushSetup(env, accounts)).toEqual({
      state: 'on',
      config: {
        origin: 'https://weather.example',
        subject: 'https://weather.example',
        publicKey,
        privateKey
      }
    })
  })

  it('names a site on this computer as https: push services take nothing else', () => {
    const local: AuthSetup = {
      state: 'on',
      config: { ...authConfig, origin: 'http://127.0.0.1:3100' }
    }
    expect(loadPushSetup(env, local)).toMatchObject({
      config: { origin: 'http://127.0.0.1:3100', subject: 'https://127.0.0.1:3100' }
    })
  })

  it.each([
    ['half a pair', { VAPID_PUBLIC_KEY: publicKey }, /without VAPID_PRIVATE_KEY/],
    ['the other half', { VAPID_PRIVATE_KEY: privateKey }, /without VAPID_PUBLIC_KEY/],
    ['keys of two pairs', { ...env, VAPID_PUBLIC_KEY: keyPair().publicKey }, /not a pair/],
    ['a key with padding', { ...env, VAPID_PRIVATE_KEY: `${privateKey}=` }, /not a pair/],
    ['something else', { ...env, VAPID_PRIVATE_KEY: 'nonsense' }, /not a pair/],
    [
      'the two swapped',
      { VAPID_PUBLIC_KEY: privateKey, VAPID_PRIVATE_KEY: publicKey },
      /not a pair/
    ]
  ])('is misconfigured with %s, and quotes no value', (_, values, problem) => {
    const setup = loadPushSetup(values, accounts)
    expect(setup).toEqual({
      state: 'misconfigured',
      problems: [expect.stringMatching(problem) as string]
    })
    for (const value of [publicKey, privateKey, 'nonsense'])
      expect(JSON.stringify(setup)).not.toContain(value)
  })

  it.each<AuthSetup>([{ state: 'off' }, { state: 'misconfigured', problems: ['x'] }])(
    'needs accounts, which are $state',
    (auth) => {
      expect(loadPushSetup(env, auth)).toEqual({
        state: 'misconfigured',
        problems: [expect.stringContaining('accounts are not on') as string]
      })
    }
  )
})
