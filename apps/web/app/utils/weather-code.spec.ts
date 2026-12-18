import { describe, expect, it } from 'vitest'
import { weatherKind } from './weather-code'

describe('weatherKind', () => {
  it.each([
    [0, true, 'clear'],
    [0, false, 'clear-night'],
    [2, false, 'partly-cloudy-night'],
    [3, false, 'cloudy'],
    [48, true, 'fog'],
    [55, true, 'drizzle'],
    [61, true, 'rain'],
    [67, true, 'rain'],
    [75, true, 'snow'],
    [86, true, 'snow'],
    [81, false, 'showers'],
    [95, true, 'thunderstorm'],
    [99, true, 'thunderstorm']
  ] as const)('%d by %s is %s', (code, isDay, kind) => {
    expect(weatherKind(code, isDay)).toBe(kind)
  })

  it('treats an unknown day or night flag as day', () => {
    expect(weatherKind(0)).toBe('clear')
    expect(weatherKind(1, null)).toBe('partly-cloudy')
  })

  it('gives unknown for a missing, unlisted or odd code', () => {
    expect(weatherKind(null)).toBe('unknown')
    expect(weatherKind(150)).toBe('unknown')
    expect(weatherKind(-1)).toBe('unknown')
    expect(weatherKind(2.5)).toBe('unknown')
    expect(weatherKind(Number.NaN, false)).toBe('unknown')
  })
})
