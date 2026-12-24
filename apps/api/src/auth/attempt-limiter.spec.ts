import { describe, expect, it } from 'vitest'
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

  it('gives back what did not count, and starts anew for one client', () => {
    const limiter = new AttemptLimiter({ hour: 1 }, () => START)
    limiter.refund('a')
    limiter.take('a')
    limiter.refund('a')
    limiter.refund('a')
    limiter.take('a')
    limiter.take('b')
    expect(() => limiter.take('a')).toThrow(TooManyAttemptsError)
    limiter.forget('a')
    limiter.take('a')
    expect(() => limiter.take('b')).toThrow(TooManyAttemptsError)
  })
})
