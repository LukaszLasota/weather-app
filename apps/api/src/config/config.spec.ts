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

  it('throws a named error when DATABASE_URL is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/)
    expect(() => loadConfig({ DATABASE_URL: '' })).toThrow(/DATABASE_URL/)
  })

  it('defaults the port to 3001', () => {
    expect(loadConfig({ DATABASE_URL }).port).toBe(3001)
  })

  it.each(['abc', '0', '65536', '3001.5', ' 3001', '3e3'])(
    'rejects PORT=%j with a named error',
    (PORT) => {
      expect(() => loadConfig({ DATABASE_URL, PORT })).toThrow(/PORT/)
    }
  )
})
