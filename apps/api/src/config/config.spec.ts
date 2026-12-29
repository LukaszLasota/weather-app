import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.js'

const DATABASE_URL = 'mysql://db:db@db:3306/db'

describe('loadConfig', () => {
  it('reads the database URL and the port', () => {
    const config = loadConfig({ DATABASE_URL, PORT: '4000' })
    expect(config.databaseUrl).toBe(DATABASE_URL)
    expect(config.port).toBe(4000)
    expect(config.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('reads the unix socket to listen on, which is off when empty', () => {
    const socket = '/home/someone/weatherhub/run/api.sock'
    expect(loadConfig({ DATABASE_URL, API_SOCKET: socket }).socket).toBe(socket)
    expect(loadConfig({ DATABASE_URL, API_SOCKET: '' }).socket).toBeUndefined()
    expect(loadConfig({ DATABASE_URL }).socket).toBeUndefined()
    // Node would take a bare name for a file in the current directory.
    expect(() => loadConfig({ DATABASE_URL, API_SOCKET: 'api.sock' })).toThrow(/API_SOCKET/)
  })

  it('starts with wrong account settings: accounts stay off', () => {
    const config = loadConfig({ DATABASE_URL, APP_ORIGIN: 'nonsense', GOOGLE_CLIENT_ID: 'x' })
    expect(config.databaseUrl).toBe(DATABASE_URL)
    expect(config.auth.state).toBe('misconfigured')
    expect(loadConfig({ DATABASE_URL }).auth).toEqual({ state: 'off' })
  })

  it('starts with wrong settings for notifications: they stay off', () => {
    const config = loadConfig({ DATABASE_URL, VAPID_PUBLIC_KEY: 'nonsense' })
    expect(config.push.state).toBe('misconfigured')
    expect(loadConfig({ DATABASE_URL }).push).toEqual({ state: 'off' })
  })

  it('accepts a percent-encoded password', () => {
    const url = 'mysql://user:Zp4%23pw@db:3306/weather'
    expect(loadConfig({ DATABASE_URL: url }).databaseUrl).toBe(url)
  })

  it('accepts a socket path for a user that may connect from localhost only', () => {
    const url = 'mysql://user:pw@localhost/weather?socketPath=/var/lib/mysql/mysql.sock'
    expect(loadConfig({ DATABASE_URL: url }).databaseUrl).toBe(url)
  })

  it.each([
    ['a misspelt socket option', '?socketpath=/var/lib/mysql/mysql.sock'],
    ['a relative socket path', '?socketPath=mysql.sock'],
    ['another connection option', '?multipleStatements=true'],
    ['a second option', '?socketPath=/var/lib/mysql/mysql.sock&debug=true']
  ])('rejects DATABASE_URL with %s, without echoing it', (_case, query) => {
    const url = `mysql://user:SECRETpw@localhost/weather${query}`
    expect(() => loadConfig({ DATABASE_URL: url })).toThrow(/DATABASE_URL/)
    expect(() => loadConfig({ DATABASE_URL: url })).not.toThrow(/SECRET/)
  })

  it.each([
    ['a raw # in the password', 'mysql://user:Zp4#SECRETpw@db:3306/weather'],
    ['a stray % in the password', 'mysql://user:SECRET%zz@db:3306/weather'],
    ['another protocol', 'postgres://user:SECRETpw@db:5432/weather'],
    ['no database name', 'mysql://user:SECRETpw@db:3306/'],
    ['no user', 'mysql://db:3306/weather'],
    ['a stray % in the database name', 'mysql://user:SECRETpw@db:3306/wea%zzther'],
    ['not a URL', 'SECRET']
  ])('rejects DATABASE_URL with %s, without echoing it', (_case, url) => {
    let message = ''
    try {
      loadConfig({ DATABASE_URL: url })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/DATABASE_URL/)
    expect(message).not.toMatch(/SECRET/)
  })

  it('throws a named error when DATABASE_URL is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/)
    expect(() => loadConfig({ DATABASE_URL: '' })).toThrow(/DATABASE_URL/)
  })

  it('defaults the port to 3001', () => {
    expect(loadConfig({ DATABASE_URL }).port).toBe(3001)
  })

  it.each([1, 65535])('accepts PORT=%i', (port) => {
    expect(loadConfig({ DATABASE_URL, PORT: String(port) }).port).toBe(port)
  })

  it.each(['abc', '0', '65536', '3001.5', ' 3001', '3e3'])(
    'rejects PORT=%j with a named error',
    (PORT) => {
      expect(() => loadConfig({ DATABASE_URL, PORT })).toThrow(/PORT/)
    }
  )
})
