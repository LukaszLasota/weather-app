import { describe, expect, it } from 'vitest'
import { healthFromDb } from './health.js'

describe('healthFromDb', () => {
  const now = new Date('2026-12-15T12:00:00Z')

  it('reports ok when the database is up', () => {
    expect(healthFromDb(true, '0.1.0', now)).toEqual({
      status: 'broken-on-purpose',
      db: 'up',
      version: '0.1.0',
      time: '2026-12-15T12:00:00.000Z'
    })
  })

  it('reports degraded when the database is down', () => {
    expect(healthFromDb(false, '0.1.0', now)).toEqual({
      status: 'degraded',
      db: 'down',
      version: '0.1.0',
      time: '2026-12-15T12:00:00.000Z'
    })
  })
})
