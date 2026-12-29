import { describe, expect, it } from 'vitest'
import { warningEvent } from './warning-events.js'

describe('warningEvent', () => {
  it('knows the names of IMGW, however they are spaced and written', () => {
    expect(warningEvent('Silny wiatr')).toBe('wind')
    for (const name of [
      'Zawieje/zamiecie śnieżne',
      ' ZAWIEJE / zamiecie  śnieżne ',
      'zawieje  /  zamiecie\nśnieżne'
    ])
      expect(warningEvent(name)).toBe('blowingSnow')
  })

  it('knows no others, not even those every object has', () => {
    expect(warningEvent('Trąba powietrzna')).toBeNull()
    expect(warningEvent('constructor')).toBeNull()
  })

  it('is not slow on a long run of spaces', () => {
    const name = `a${' '.repeat(100_000)}b`
    const start = performance.now()
    expect(warningEvent(name)).toBeNull()
    // Seconds before, when the spaces around a slash were looked for first.
    expect(performance.now() - start).toBeLessThan(500)
  })
})
