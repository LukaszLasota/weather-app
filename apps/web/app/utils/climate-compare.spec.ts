import { MAP_CITIES } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { archiveFixture } from '../../test/climate-archive-fixture'
import { citiesByName, cityOf, compareArchives, parsePair } from './climate-compare'

const WARSAW = 756135
const KRAKOW = 3094802
const MIELEC = MAP_CITIES.find((city) => city.name.pl === 'Mielec')!.id

describe('parsePair', () => {
  it('takes the cities of the address', () => {
    expect(parsePair(String(MIELEC), String(KRAKOW))).toEqual({ a: MIELEC, b: KRAKOW })
  })

  it('puts the largest city in place of a missing, unknown or repeated one', () => {
    const largest = MAP_CITIES[0]!.id
    const next = MAP_CITIES[1]!.id
    expect(largest).toBe(WARSAW)
    expect(parsePair(undefined, undefined)).toEqual({ a: largest, b: next })
    expect(parsePair(null, String(largest))).toEqual({ a: next, b: largest })
    expect(parsePair(String(MIELEC), 'x')).toEqual({ a: MIELEC, b: largest })
    expect(parsePair(String(largest), String(largest))).toEqual({ a: largest, b: next })
    expect(parsePair('5', ['1', '2'])).toEqual({ a: largest, b: next })
    expect(parsePair(` ${MIELEC}`, `${KRAKOW}.0`)).toEqual({ a: largest, b: next })
  })
})

describe('citiesByName', () => {
  it('sorts them in the order of the language, each once', () => {
    const names = citiesByName('pl', 'pl-PL').map((city) => city.name.pl)
    expect(names).toHaveLength(MAP_CITIES.length)
    // Ł after L, not at the end.
    expect(names.indexOf('Łódź')).toBe(names.indexOf('Lublin') + 1)
    expect(cityOf(MIELEC).name.pl).toBe('Mielec')
  })
})

describe('compareArchives', () => {
  const warmer = (by: number, years = archiveFixture().years) =>
    years.map((year) => ({ ...year, mean: Number((year.mean + by).toFixed(2)) }))

  it('has the means of the last ten years, and how each city changed', () => {
    const a = archiveFixture()
    const b = archiveFixture({ years: warmer(1.5) })
    const { period, recent, reference, ...sides } = compareArchives(a, b)
    expect([period, recent, reference]).toEqual([
      { from: 1940, to: 2025 },
      { from: 2016, to: 2025 },
      { from: 1961, to: 1990 }
    ])
    expect(sides.b.mean - sides.a.mean).toBeCloseTo(1.5, 6)
    // Exactly the last ten years.
    expect(sides.a.mean).toBeCloseTo(9.545, 6)
    expect(sides.a.precipitation).toBeCloseTo(612.3, 6)
    expect(sides.a.change).toBeCloseTo(sides.a.mean - 8.07, 3)
  })

  it('ends with the last year both have, as in January', () => {
    const a = archiveFixture()
    const short = archiveFixture({ years: a.years.slice(0, -1), period: { from: 1940, to: 2024 } })
    for (const [one, other] of [
      [a, short],
      [short, a]
    ] as const) {
      const { period, recent, a: first, b: second } = compareArchives(one, other)
      expect(period.to).toBe(2024)
      expect(recent).toEqual({ from: 2015, to: 2024 })
      expect(first.years.at(-1)?.year).toBe(2024)
      expect(second.years).toHaveLength(first.years.length)
      expect(first.mean).toBeCloseTo(second.mean, 6)
    }
  })
})
