import { describe, expect, it } from 'vitest'
import {
  BUDGET_LIMITS,
  blockedUntilFrom429,
  MAX_BLOCK_MS,
  MIN_BLOCK_MS,
  windowEnd,
  windowStart,
  type WindowKind
} from './budget-windows.js'

const iso = (date: Date) => date.toISOString()

describe('budget windows', () => {
  it('has the thresholds from the plan', () => {
    expect(BUDGET_LIMITS).toEqual({ minute: 300, hour: 2500, day: 5000, month: 150_000 })
  })

  it('finds start and end at the last moment of a year', () => {
    const now = new Date('2026-12-31T23:59:59.500Z')
    const expected: Record<WindowKind, [string, string]> = {
      minute: ['2026-12-31T23:59:00.000Z', '2027-01-01T00:00:00.000Z'],
      hour: ['2026-12-31T23:00:00.000Z', '2027-01-01T00:00:00.000Z'],
      day: ['2026-12-31T00:00:00.000Z', '2027-01-01T00:00:00.000Z'],
      month: ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z']
    }
    for (const [kind, [start, end]] of Object.entries(expected) as [
      WindowKind,
      [string, string]
    ][]) {
      expect(iso(windowStart(kind, now)), kind).toBe(start)
      expect(iso(windowEnd(kind, now)), kind).toBe(end)
    }
  })

  it('puts the exact start of a window in that window', () => {
    const now = new Date('2026-03-01T00:00:00.000Z')
    expect(iso(windowStart('month', now))).toBe('2026-03-01T00:00:00.000Z')
    expect(iso(windowEnd('minute', now))).toBe('2026-03-01T00:01:00.000Z')
  })

  it('ends February on the first of March, also in a leap year', () => {
    expect(iso(windowEnd('month', new Date('2026-02-15T10:00:00Z')))).toBe(
      '2026-03-01T00:00:00.000Z'
    )
    expect(iso(windowEnd('day', new Date('2028-02-28T10:00:00Z')))).toBe('2028-02-29T00:00:00.000Z')
  })
})

describe('blockedUntilFrom429', () => {
  const now = new Date('2026-12-17T12:34:56.789Z')

  it('takes Retry-After as seconds', () => {
    expect(iso(blockedUntilFrom429('120', null, now))).toBe('2026-12-17T12:36:56.789Z')
    // Zero, or anything under a minute, still blocks for MIN_BLOCK_MS.
    expect(iso(blockedUntilFrom429(' 0 ', null, now))).toBe('2026-12-17T12:35:56.789Z')
    expect(iso(blockedUntilFrom429('5', null, now))).toBe('2026-12-17T12:35:56.789Z')
  })

  it('takes Retry-After as an HTTP date', () => {
    expect(iso(blockedUntilFrom429('Thu, 31 Dec 2026 23:00:00 GMT', null, now))).toBe(
      '2026-12-31T23:00:00.000Z'
    )
  })

  it('ignores a Retry-After it cannot use and falls back to the reason', () => {
    for (const header of ['soon', '-5', '1.5', '2026-12-31', 'Wed, 16 Dec 2026 10:00:00 GMT'])
      expect(
        iso(blockedUntilFrom429(header, 'Hourly API request limit exceeded', now)),
        header
      ).toBe('2026-12-17T13:00:00.000Z')
  })

  it('blocks to the end of the window the reason names', () => {
    const cases: [string, string][] = [
      ['Daily API request limit exceeded. Please try again tomorrow.', '2026-12-18T00:00:00.000Z'],
      [
        'Hourly API request limit exceeded. Please try again in the next hour.',
        '2026-12-17T13:00:00.000Z'
      ],
      [
        'Minutely API request limit exceeded. Please try again in one minute.',
        // the minute ends in 3 s, so the one-minute floor applies
        '2026-12-17T12:35:56.789Z'
      ],
      ['monthly api request limit exceeded', '2027-01-01T00:00:00.000Z']
    ]
    for (const [reason, until] of cases)
      expect(iso(blockedUntilFrom429(null, reason, now)), reason).toBe(until)
  })

  it('blocks for at least a minute when the named window ends sooner', () => {
    const late = new Date('2026-12-17T23:59:59.900Z')
    expect(iso(blockedUntilFrom429(null, 'Daily API request limit exceeded', late))).toBe(
      '2026-12-18T00:00:59.900Z'
    )
  })

  it('blocks for a minute when too many requests came at once', () => {
    // Over as soon as the other requests end; Open-Meteo sends no Retry-After with it.
    expect(iso(blockedUntilFrom429(null, 'Too many concurrent requests', now))).toBe(
      '2026-12-17T12:35:56.789Z'
    )
    expect(iso(blockedUntilFrom429('120', 'Too many concurrent requests', now))).toBe(
      '2026-12-17T12:36:56.789Z'
    )
  })

  it('blocks for one hour without a usable header or reason', () => {
    expect(iso(blockedUntilFrom429(null, null, now))).toBe('2026-12-17T13:34:56.789Z')
    expect(iso(blockedUntilFrom429(null, 'Too many requests', now))).toBe(
      '2026-12-17T13:34:56.789Z'
    )
  })

  it('keeps the minimum block at one minute', () => {
    expect(MIN_BLOCK_MS).toBe(60_000)
  })

  it('never blocks longer than MAX_BLOCK_MS', () => {
    const max = now.getTime() + MAX_BLOCK_MS
    expect(blockedUntilFrom429('9999999999', null, now).getTime()).toBe(max)
    expect(blockedUntilFrom429('Fri, 31 Dec 2100 23:00:00 GMT', null, now).getTime()).toBe(max)
  })
})
