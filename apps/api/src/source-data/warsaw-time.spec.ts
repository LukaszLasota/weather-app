import { describe, expect, it } from 'vitest'
import { warsawToUtc, warsawTomorrow } from './warsaw-time.js'

const utc = (text: string) => warsawToUtc(text)?.toISOString() ?? null

describe('warsawToUtc', () => {
  it('takes an hour off in winter and two in summer', () => {
    expect(utc('2026-11-21 12:00:00')).toBe('2026-11-21T11:00:00.000Z')
    expect(utc('2026-07-01 00:30:00')).toBe('2026-06-30T22:30:00.000Z')
    expect(utc(' 2026-01-01 00:00:00 ')).toBe('2025-12-31T23:00:00.000Z')
  })

  it('knows the hours around the clock changes', () => {
    // Summer time starts on 29 March 2026 at 01:00 UTC and ends on 25 October at 01:00 UTC.
    expect(utc('2026-03-29 01:59:59')).toBe('2026-03-29T00:59:59.000Z')
    expect(utc('2026-03-29 03:00:00')).toBe('2026-03-29T01:00:00.000Z')
    expect(utc('2026-10-25 01:59:59')).toBe('2026-10-24T23:59:59.000Z')
    expect(utc('2026-10-25 03:00:00')).toBe('2026-10-25T02:00:00.000Z')
  })

  it('reads an hour that comes twice as the first one, a skipped one as the next', () => {
    expect(utc('2026-10-25 02:30:00')).toBe('2026-10-25T00:30:00.000Z')
    expect(utc('2026-03-29 02:30:00')).toBe('2026-03-29T01:30:00.000Z')
  })

  it.each([
    '',
    '2026-11-21',
    '2026-02-30 12:00:00',
    '2026-11-21 24:30:00',
    '21.11.2026 12:00',
    // Dates JavaScript has, the second one too far back for Intl.
    '+012026-11-21 12:00:00',
    '-271821-04-20 00:00:00',
    '-'
  ])('has no time for %j', (text) => {
    expect(warsawToUtc(text)).toBeNull()
  })
})

describe('warsawTomorrow', () => {
  it.each([
    ['2026-12-29T17:00:00Z', '2026-12-30'],
    ['2026-12-31T17:00:00Z', '2027-01-01'],
    // Already the next day in Poland.
    ['2026-12-29T23:30:00Z', '2026-12-31'],
    // The evenings before and on the days of 23 and 25 hours.
    ['2027-03-27T21:30:00Z', '2027-03-28'],
    ['2027-03-28T20:30:00Z', '2027-03-29'],
    ['2026-10-24T21:30:00Z', '2026-10-25'],
    ['2026-10-25T21:30:00Z', '2026-10-26']
  ])('at %s is %s', (now, date) => {
    expect(warsawTomorrow(new Date(now))).toBe(date)
  })
})
