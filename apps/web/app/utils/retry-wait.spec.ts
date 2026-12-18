import { describe, expect, it } from 'vitest'
import { retryWait } from './retry-wait'

describe('retryWait', () => {
  it.each([
    [30, { unit: 'seconds', n: 30 }],
    [90, { unit: 'seconds', n: 90 }],
    [91, { unit: 'minutes', n: 2 }],
    [3540, { unit: 'minutes', n: 59 }],
    [5400, { unit: 'hours', n: 2 }],
    [86400, { unit: 'hours', n: 24 }]
  ] as const)('%d s is %o', (seconds, wait) => {
    expect(retryWait(seconds)).toEqual(wait)
  })

  it('gives null without a usable wait', () => {
    expect(retryWait(null)).toBeNull()
    expect(retryWait(0)).toBeNull()
    expect(retryWait(Number.NaN)).toBeNull()
  })
})
