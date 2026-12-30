import { describe, expect, it } from 'vitest'
import {
  dayLength,
  formatLocalDate,
  formatLocalDay,
  formatLocalMoment,
  formatLocalTime,
  placeNow
} from './local-time'

// vitest.config.ts runs the tests in America/New_York: the place's local time
// must not shift with the browser's time zone.
describe('local time of a place', () => {
  it('runs in a time zone other than UTC', () => {
    expect(new Date('2026-12-17T03:00:00Z').getTimezoneOffset()).not.toBe(0)
  })

  it('formats the hour as given', () => {
    expect(formatLocalTime('2026-12-17T03:00', 'pl')).toBe('03:00')
    expect(formatLocalTime('2026-12-17T15:00', 'en')).toBe('15:00')
  })

  it('formats the day as given', () => {
    expect(formatLocalDay('2026-12-16', 'pl', 'short')).toBe('śr 16')
    expect(formatLocalDay('2026-12-16', 'en', 'short')).toBe('Wed 16')
    expect(formatLocalDay('2026-12-16', 'pl', 'long')).toBe('środa, 16 grudnia')
    expect(formatLocalDay('2026-12-16T23:30', 'en-GB', 'long')).toBe('Wednesday 16 December')
    expect(formatLocalDay('2026-12-16', 'pl-PL', 'medium')).toBe('śr. 16 grudnia')
    expect(formatLocalDay('2026-12-16', 'en-GB', 'medium')).toBe('Wed 16 December')
  })

  it('formats a day with its year', () => {
    expect(formatLocalDate('1987-01-14', 'pl-PL')).toBe('14 stycznia 1987')
    expect(formatLocalDate('2015-08-08', 'en-GB')).toBe('8 August 2015')
  })

  it('names the day of a time as far as it takes to know which one', () => {
    const moment = (local: string, now: string, locale = 'pl-PL') =>
      formatLocalMoment(local, now, locale)
    expect(moment('2026-12-30T07:05', '2026-12-30T23:59')).toBe('07:05')
    expect(moment('2026-12-31T07:05', '2026-12-30T23:59')).toBe('czw 31, 07:05')
    // The same weekday comes back in a week.
    expect(moment('2026-12-24T14:00', '2026-12-30T10:00')).toBe('czw 24, 14:00')
    expect(moment('2027-01-05T14:00', '2026-12-30T10:00')).toBe('wt 5, 14:00')
    expect(moment('2026-05-29T14:00', '2026-06-05T10:00')).toBe('pt. 29 maja, 14:00')
    expect(moment('2026-05-29T14:00', '2026-06-05T10:00', 'en-GB')).toBe('Fri 29 May, 14:00')
    expect(moment('2026-12-20T14:00', '2027-01-03T10:00')).toBe('20 grudnia 2026, 14:00')
  })

  it('measures the day between sunrise and sunset', () => {
    expect(dayLength('2026-12-15T07:28', '2026-12-15T15:41')).toEqual({ hours: 8, minutes: 13 })
    expect(dayLength(null, '2026-12-15T15:41')).toBeNull()
    expect(dayLength('2026-12-15T07:28', null)).toBeNull()
    expect(dayLength('2026-12-15T12:00', '2026-12-15T11:00')).toBeNull()
  })

  it("gives the place's current time in the API's format", () => {
    expect(placeNow(3600, new Date('2026-12-17T14:30:00Z'))).toBe('2026-12-17T15:30')
    expect(placeNow(-18000, new Date('2026-12-17T02:05:59Z'))).toBe('2026-12-16T21:05')
  })
})
