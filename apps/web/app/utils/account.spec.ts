import { describe, expect, it } from 'vitest'
import { accountFailureText, initials } from './account'
import { ApiFailure } from './api'

describe('initials', () => {
  it.each([
    ['Jan Kowalski', 'JK'],
    ['  anna maria nowak ', 'AN'],
    ['jank', 'J'],
    ['Łucja Żak', 'ŁŻ'],
    ['😀 Emoji', '😀E'],
    ['', 'E'],
    ['   ', 'E']
  ])('%j: %s', (name, expected) => {
    expect(initials({ name, email: 'ewa@example.com' })).toBe(expected)
  })
})

describe('accountFailureText', () => {
  const t = (key: string, named?: Record<string, unknown>) =>
    named ? `${key} ${JSON.stringify(named)}` : key

  it.each([
    [new ApiFailure('unavailable'), 'account.failure.unavailable'],
    [new ApiFailure('network'), 'account.failure.network'],
    [new ApiFailure('blocked'), 'account.failure.blocked'],
    [new ApiFailure('unknown'), 'account.failure.failed'],
    [new ApiFailure('rate_limited'), 'account.failure.rateLimitedSoon'],
    [
      new ApiFailure('rate_limited', 30),
      'account.failure.rateLimited {"wait":"wait.seconds {\\"n\\":30}"}'
    ]
  ])('%s', (failure, expected) => {
    expect(accountFailureText(failure, t)).toBe(expected)
  })
})
