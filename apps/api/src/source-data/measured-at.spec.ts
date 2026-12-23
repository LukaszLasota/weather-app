import { describe, expect, it } from 'vitest'
import { fromFuture, isCurrent, readingsHoldUntil } from './measured-at.js'

const NOW = Date.parse('2026-12-23T12:20:00Z')
const MINUTE = 60_000

describe('measured-at', () => {
  it('takes a clock a little ahead, but no more', () => {
    expect(fromFuture(NOW + 15 * MINUTE, NOW)).toBe(false)
    expect(fromFuture(NOW + 15 * MINUTE + 1, NOW)).toBe(true)
  })

  it('takes a measurement for current until its age', () => {
    expect(isCurrent(NOW - 60 * MINUTE, NOW, 60 * MINUTE)).toBe(true)
    expect(isCurrent(NOW - 60 * MINUTE - 1, NOW, 60 * MINUTE)).toBe(false)
    expect(isCurrent(NOW + 16 * MINUTE, NOW, 60 * MINUTE)).toBe(false)
  })

  it('keeps an answer as long as its oldest reading', () => {
    const reading = (at: number) => ({ measuredAt: new Date(at).toISOString() })
    expect(readingsHoldUntil([null, reading(NOW), reading(NOW - MINUTE)], 5 * MINUTE)).toBe(
      NOW + 4 * MINUTE
    )
    expect(readingsHoldUntil([null, undefined], MINUTE)).toBe(Infinity)
  })
})
