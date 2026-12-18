import { describe, expect, it } from 'vitest'
import { ApiFailure } from './api'
import { failureText } from './failure-text'

const t = (key: string, named: Record<string, unknown> = {}) =>
  Object.keys(named).length ? `${key} ${JSON.stringify(named)}` : key

describe('failureText', () => {
  it.each([
    [
      new ApiFailure('rate_limited', 30),
      'place.error.rateLimited {"wait":"wait.seconds {\\"n\\":30}"}'
    ],
    [new ApiFailure('rate_limited'), 'place.error.rateLimitedSoon'],
    [new ApiFailure('unavailable'), 'place.error.unavailable'],
    [new ApiFailure('network'), 'place.error.network'],
    [new ApiFailure('unknown'), 'place.error.failed'],
    [null, 'place.error.failed']
  ])('%o', (failure, text) => {
    expect(failureText(failure, t)).toBe(text)
  })
})
