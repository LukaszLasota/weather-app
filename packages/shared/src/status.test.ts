import { describe, expect, it } from 'vitest'
import { statusResponseSchema } from './status.js'

const counts = { hit: 1, miss: 2, stale: 0, refused: 0, error: 0 }
const window = { used: 1.5, limit: 300 }
const status = {
  version: '0.1.0',
  accounts: 'off',
  notifications: 'off',
  uptimeSeconds: 60,
  memoryRssMb: 101.3,
  cache: {
    current: counts,
    forecast: counts,
    search: counts,
    place: counts,
    warnings: counts,
    rivers: counts,
    air: counts,
    airStations: counts
  },
  upstream: { calls: 3, errors: 1, budgetRejections: 0 },
  budget: { minute: window, hour: window, day: window, month: window },
  blockedUntil: '2026-12-17T12:00:00.000Z'
}

describe('statusResponseSchema', () => {
  it('accepts a full status', () => {
    expect(statusResponseSchema.parse(status)).toEqual(status)
  })

  it('accepts no budget and no block (the database does not answer)', () => {
    const parsed = statusResponseSchema.parse({ ...status, budget: null, blockedUntil: null })
    expect(parsed.budget).toBeNull()
  })

  it.each([
    ['a negative counter', { ...status, upstream: { ...status.upstream, calls: -1 } }],
    ['an unknown state of the accounts', { ...status, accounts: 'maybe' }],
    ['an unknown state of the notifications', { ...status, notifications: 'maybe' }],
    ['a fractional counter', { ...status, uptimeSeconds: 1.5 }],
    [
      'a missing cache kind',
      { ...status, cache: { current: counts, forecast: counts, search: counts } }
    ],
    ['a block that is not a date', { ...status, blockedUntil: 'soon' }],
    ['a zero limit', { ...status, budget: { ...status.budget, day: { used: 0, limit: 0 } } }]
  ])('rejects %s', (_name, value) => {
    expect(statusResponseSchema.safeParse(value).success).toBe(false)
  })
})
