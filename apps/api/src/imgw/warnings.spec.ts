import { hydroWarningSchema, meteoWarningSchema } from '@weatherhub/shared'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readCounties } from '../counties/counties.service.js'
import { parseHydroWarnings, parseMeteoWarnings } from './warnings.js'

// meteo.json: the answer of 19 December 2026 (from the Internet Archive);
// hydro.json: three warnings of 23 December 2026, their catchment lists cut.
const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), 'utf8')
  ) as Record<string, unknown>[]

describe('parseMeteoWarnings', () => {
  it('reads real warnings: times in UTC, no comment for "Brak."', () => {
    const { entries: warnings, skipped } = parseMeteoWarnings(fixture('meteo'))!
    expect(skipped).toBe(0)
    expect(warnings).toHaveLength(4)
    for (const warning of warnings) expect(meteoWarningSchema.parse(warning)).toEqual(warning)
    expect(warnings[0]).toMatchObject({
      id: 'Sk20261218091402444',
      event: 'Silny wiatr',
      level: 1,
      probability: 80,
      from: '2026-12-18T15:00:00.000Z',
      to: '2026-12-19T19:00:00.000Z',
      publishedAt: '2026-12-18T09:14:00.000Z',
      comment: 'Ostrzeżenie może być kontynuowane.',
      counties: ['1210', '1211', '1217', '1262']
    })
    const [entry] = fixture('meteo')
    expect(parseMeteoWarnings([{ ...entry, komentarz: 'Brak.' }])!.entries[0]!.comment).toBeNull()
  })

  it('names counties the border file knows', () => {
    const known = new Set(readCounties().map(({ code }) => code))
    const codes = parseMeteoWarnings(fixture('meteo'))!.entries.flatMap((w) => w.counties)
    expect(codes.filter((code) => !known.has(code))).toEqual([])
  })

  it('reads the message IMGW sends without warnings as an empty list', () => {
    expect(parseMeteoWarnings(fixture('meteo-none'))).toMatchObject({ entries: [], skipped: 0 })
    expect(parseMeteoWarnings([])).toMatchObject({ entries: [], skipped: 0 })
  })

  it('takes any other answer for a failure, never for "no warnings"', () => {
    for (const raw of [null, {}, 'x', { message: 'Internal error' }])
      expect(parseMeteoWarnings(raw)).toBeNull()
    const { entries: warnings, skipped, wrongFields } = parseMeteoWarnings([null, { id: 'x' }])!
    expect([warnings, skipped]).toEqual([[], 2])
    expect(wrongFields).toEqual(expect.arrayContaining(['entry', 'stopien', 'teryt']))
  })

  it.each([
    ['an unknown level', { stopien: '4' }],
    ['no counties', { teryt: [] }],
    ['a broken time', { obowiazuje_do: '2026-13-01 00:00:00' }],
    ['a time before the year 0', { obowiazuje_od: '0000-01-01 00:00:00' }],
    ['a year far out of range', { obowiazuje_od: '-271821-04-20 00:00:00' }],
    ['no text', { tresc: ' ' }]
  ])('leaves out one with %s and keeps the others', (_, change) => {
    const [first, ...others] = fixture('meteo')
    const {
      entries: warnings,
      skipped,
      wrongFields
    } = parseMeteoWarnings([{ ...first, ...change }, ...others])!
    expect(skipped).toBe(1)
    expect(wrongFields).toEqual(Object.keys(change))
    expect(warnings).toHaveLength(3)
  })

  it('keeps a warning without a probability and a comment, and one of two copies', () => {
    const [entry] = fixture('meteo')
    const bare = { ...entry }
    delete bare.komentarz
    delete bare.prawdopodobienstwo
    expect(parseMeteoWarnings([bare])!.entries[0]).toMatchObject({
      probability: null,
      comment: null
    })
    const { entries: warnings } = parseMeteoWarnings([
      { ...entry, prawdopodobienstwo: null },
      entry
    ])!
    expect(warnings).toHaveLength(1)
    expect(parseMeteoWarnings([{ ...entry, prawdopodobienstwo: '' }])!.entries[0]).toMatchObject({
      probability: null
    })
  })
})

describe('parseHydroWarnings', () => {
  it('reads a flood warning and droughts, which have no level and no end', () => {
    const { entries: warnings, skipped } = parseHydroWarnings(fixture('hydro'))!
    expect(skipped).toBe(0)
    for (const warning of warnings) expect(hydroWarningSchema.parse(warning)).toEqual(warning)
    expect(warnings.map(({ level, to }) => [level, to === null])).toEqual([
      [1, false],
      [null, true],
      [null, true]
    ])
    expect(new Set(warnings.map(({ id }) => id)).size).toBe(3)
    // "małopolskie, zlewnie Małej Wisły oraz Soły, gwałtowne wzrosty stanów wody"
    expect(warnings[0]!.areas).toEqual([
      { voivodeship: '12', description: 'zlewnie Małej Wisły oraz Soły' }
    ])
    expect(warnings[1]!.areas.map((area) => area.voivodeship)).toEqual(['10', '16', '24', '30'])
  })

  it('takes only a real date of the year 9999 for "until further notice"', () => {
    const end = (data_do: string) => parseHydroWarnings([{ ...fixture('hydro')[0], data_do }])!
    expect(end(' 9999-12-31 23:59:59 ').entries[0]!.to).toBeNull()
    expect(end('9999-not-a-date')).toMatchObject({ entries: [], wrongFields: ['data_do'] })
  })

  it('keeps a warning for a voivodeship it does not know', () => {
    const [entry] = fixture('hydro')
    const { entries: warnings } = parseHydroWarnings([
      { ...entry, obszary: [{ wojewodztwo: '-', opis: 'Bałtyk' }] }
    ])!
    expect(warnings[0]!.areas).toEqual([{ voivodeship: null, description: 'Bałtyk' }])
  })
})
