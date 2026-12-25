import { describe, expect, it } from 'vitest'
import { MAX_TRACKED_CLIENTS } from '../http/window-quota.js'
import { AttemptLimiter, PasswordLimits, TooManyAttemptsError } from './attempt-limiter.js'

const START = Date.parse('2026-12-24T12:00:30Z')

describe('PasswordLimits', () => {
  it.each(['signUps', 'resets'] as const)('allow one client five %s an hour, ten a day', (kind) => {
    let now = START
    const limits = new PasswordLimits(() => now)
    const take = (times: number) => {
      for (let i = 0; i < times; i++) limits[kind].take('a')
    }
    take(5)
    expect(() => take(1)).toThrow(TooManyAttemptsError)
    now += 60 * 60_000
    take(5)
    now += 60 * 60_000
    expect(() => take(1)).toThrow(
      expect.objectContaining({ retryAt: new Date('2026-12-25T00:00:00Z') })
    )
  })
})

describe('the wrong passwords of one address', () => {
  it('are a hundred an hour, so a stranger locks it for no longer', () => {
    let now = START
    const { failures } = new PasswordLimits(() => now)
    const take = (times: number) => {
      for (let i = 0; i < times; i++) failures.take('jan@example.com')
    }
    take(100)
    expect(() => take(1)).toThrow(
      expect.objectContaining({ retryAt: new Date('2026-12-24T13:00:00Z') })
    )
    now += 60 * 60_000
    take(100)
    expect(() => take(1)).toThrow(TooManyAttemptsError)
  })

  it('do not lock out others when someone makes up thousands of addresses', () => {
    let now = START
    const { failures } = new PasswordLimits(() => now)
    for (let i = 0; i < 100; i++) failures.take('guessed@example.com')
    for (let i = 0; i < MAX_TRACKED_CLIENTS + 500; i++) failures.take(`${i}@made-up.example`)
    expect(failures.size).toBe(MAX_TRACKED_CLIENTS)
    for (let i = 0; i < 100; i++) failures.take('jan@example.com')
    // Nor do they make room for more guesses.
    expect(() => failures.take('guessed@example.com')).toThrow(TooManyAttemptsError)
    expect(() => failures.take('jan@example.com')).toThrow(TooManyAttemptsError)
    // An hour later the old counts are worth nothing, whoever had them.
    now += 60 * 60_000
    failures.take('new@example.com')
    expect(failures.size).toBe(MAX_TRACKED_CLIENTS)
    failures.take('jan@example.com')
  })
})

describe('AttemptLimiter', () => {
  it('refuses until the window ends, and limits only the windows it was given', () => {
    let now = START
    const limiter = new AttemptLimiter({ minute: 2 }, () => now)
    limiter.take('a')
    limiter.take('a')
    limiter.take('b')
    const refused = () => limiter.take('a')
    expect(refused).toThrow(TooManyAttemptsError)
    expect(refused).toThrow(expect.objectContaining({ retryAt: new Date('2026-12-24T12:01:00Z') }))
    for (let minute = 1; minute < 60; minute++) {
      now = START + minute * 60_000
      limiter.take('a')
      limiter.take('a')
    }
  })

  it('gives back what did not count, once, and starts anew for one client', () => {
    const limiter = new AttemptLimiter({ hour: 1 }, () => START)
    const giveBack = limiter.take('a')
    giveBack()
    giveBack()
    limiter.take('a')
    limiter.take('b')
    expect(() => limiter.take('a')).toThrow(TooManyAttemptsError)
    limiter.forget('a')
    limiter.take('a')
    expect(() => limiter.take('b')).toThrow(TooManyAttemptsError)
  })

  it('gives back only to the windows it took from', () => {
    let now = Date.parse('2026-12-24T23:59:59Z')
    const limiter = new AttemptLimiter({ hour: 1, day: 1 }, () => now)
    const giveBack = limiter.take('a')
    now += 60_000
    limiter.take('a')
    giveBack()
    expect(() => limiter.take('a')).toThrow(TooManyAttemptsError)
  })

  it('starts anew also for a client that shared an entry with others', () => {
    const limiter = new AttemptLimiter({ hour: 1 }, () => START)
    for (let i = 0; i < MAX_TRACKED_CLIENTS; i++) limiter.take(`client ${i}`)
    limiter.take('a')
    expect(() => limiter.take('b')).toThrow(TooManyAttemptsError)
    limiter.forget('b')
    limiter.take('b')
    expect(() => limiter.take('b')).toThrow(TooManyAttemptsError)
    expect(() => limiter.take('c')).toThrow(TooManyAttemptsError)
  })
})
