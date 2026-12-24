import { describe, expect, it } from 'vitest'
import { loadAuthSetup } from './auth-config.js'

const SECRET = 'SECRET-'.repeat(5)
const env = { APP_ORIGIN: 'https://weather.example', AUTH_SECRET: SECRET }

function problems(extra: Record<string, string | undefined>): string {
  const setup = loadAuthSetup({ ...env, ...extra })
  if (setup.state !== 'misconfigured') throw new Error(`state: ${setup.state}`)
  const text = setup.problems.join('\n')
  // They go to the log: names of variables only.
  expect(text).not.toContain('SECRET-')
  return text
}

describe('loadAuthSetup', () => {
  it('is off without any of its variables', () => {
    expect(loadAuthSetup({})).toEqual({ state: 'off' })
    expect(loadAuthSetup({ APP_ORIGIN: '', AUTH_SECRET: ' ' })).toEqual({ state: 'off' })
  })

  it('is on with an address and a secret, each way to sign in on its own', () => {
    expect(loadAuthSetup(env)).toEqual({
      state: 'on',
      config: {
        origin: 'https://weather.example',
        secret: SECRET,
        google: null,
        github: null,
        mail: null
      }
    })
    expect(
      loadAuthSetup({
        ...env,
        GITHUB_CLIENT_ID: 'id',
        GITHUB_CLIENT_SECRET: 'key',
        MAIL_URL: 'smtp://127.0.0.1:25',
        MAIL_FROM: 'noreply@weather.example'
      })
    ).toMatchObject({
      state: 'on',
      config: {
        google: null,
        github: { clientId: 'id', clientSecret: 'key' },
        mail: { route: { smtpUrl: 'smtp://127.0.0.1:25' }, from: 'noreply@weather.example' }
      }
    })
  })

  it.each([
    ['no address', { APP_ORIGIN: undefined }, /APP_ORIGIN is not set/],
    ['a path in the address', { APP_ORIGIN: 'https://weather.example/pl' }, /APP_ORIGIN must/],
    ['a slash at the end', { APP_ORIGIN: 'https://weather.example/' }, /APP_ORIGIN must/],
    ['plain http', { APP_ORIGIN: 'http://weather.example' }, /APP_ORIGIN must/],
    ['no secret', { AUTH_SECRET: undefined }, /AUTH_SECRET is not set/],
    ['a short secret', { AUTH_SECRET: 'SECRET-short' }, /at least 32/],
    ['half of a provider', { GOOGLE_CLIENT_SECRET: 'SECRET-x' }, /without GOOGLE_CLIENT_ID/],
    ['half of the mail settings', { MAIL_FROM: 'a@b.example' }, /without MAIL_URL/],
    ['a wrong mail server', { MAIL_URL: 'SECRET-host', MAIL_FROM: 'a@b.example' }, /MAIL_URL must/],
    ['a sender with a name', { MAIL_URL: 'smtp://h', MAIL_FROM: 'W <a@b.example>' }, /MAIL_FROM/]
  ])('is misconfigured with %s', (_case, extra, expected) => {
    expect(problems(extra)).toMatch(expected)
  })

  it.each([
    ['sendmail:/usr/sbin/sendmail', { sendmailPath: '/usr/sbin/sendmail' }],
    ['smtps://user:key@mail.example:465', { smtpUrl: 'smtps://user:key@mail.example:465' }]
  ])('sends mail through %s', (url, route) => {
    const setup = loadAuthSetup({ ...env, MAIL_URL: url, MAIL_FROM: 'a@b.example' })
    expect(setup).toMatchObject({ config: { mail: { route, from: 'a@b.example' } } })
  })

  it.each(['sendmail:', 'sendmail:sendmail', 'sendmail://host/path', 'sendmail:/', 'smtp:', 'x'])(
    'takes no mail route from %s',
    (url) => expect(problems({ MAIL_URL: url, MAIL_FROM: 'a@b.example' })).toMatch(/MAIL_URL must/)
  )

  it('names every problem at once', () => {
    expect(problems({ APP_ORIGIN: undefined, GITHUB_CLIENT_ID: 'x' }).split('\n')).toHaveLength(2)
  })

  it('allows http on this computer only', () => {
    expect(loadAuthSetup({ ...env, APP_ORIGIN: 'http://127.0.0.1:3100' }).state).toBe('on')
    expect(loadAuthSetup({ ...env, APP_ORIGIN: 'http://localhost:3100' }).state).toBe('on')
  })
})
