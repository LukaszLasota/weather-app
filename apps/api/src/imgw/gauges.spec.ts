import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseGauges } from './gauges.js'

// Six entries as IMGW sent them on 2026-12-23: one without levels, one without a measurement.
const recorded = JSON.parse(
  readFileSync(new URL('./__fixtures__/gauges.json', import.meta.url), 'utf8')
) as Record<string, string | null>[]
const mielec = recorded.find((entry) => entry.stacja === 'Mielec 2')!
const parse = (...changes: Record<string, unknown>[]) =>
  parseGauges(changes.map((change, i) => ({ ...mielec, id_stacji: String(i), ...change })))!

describe('parseGauges', () => {
  it('reads a gauge, its time in UTC', () => {
    const { entries } = parseGauges(recorded)!
    expect(entries.find(({ id }) => id === '150210120')).toEqual({
      id: '150210120',
      name: 'Mielec 2',
      river: 'Wisłoka',
      latitude: Number(mielec.lat),
      longitude: Number(mielec.lon),
      warningLevel: 480,
      alarmLevel: 650,
      measured: {
        level: Number(mielec.stan_wody),
        at: new Date(`${mielec.stan_wody_data_pomiaru!.replace(' ', 'T')}Z`)
      }
    })
  })

  it('leaves out gauges without levels, and finds nothing wrong with them', () => {
    const result = parseGauges(recorded)!
    expect(result.entries).toHaveLength(
      recorded.filter((entry) => entry.stan_ostrzegawczy && entry.stan_alarmowy).length
    )
    expect(result.entries.length).toBeLessThan(recorded.length)
    expect(result).toMatchObject({ skipped: 0, wrongFields: [] })
  })

  it('keeps a gauge whose measurement is missing or unreadable', () => {
    const { entries, skipped } = parse(
      { stan_wody: null, stan_wody_data_pomiaru: null },
      { stan_wody: '' },
      { stan_wody: 'b/d' },
      { stan_wody_data_pomiaru: '2026-13-01 10:00:00' }
    )
    expect(entries.map(({ measured }) => measured)).toEqual([null, null, null, null])
    expect(skipped).toBe(0)
  })

  it('reads a level of zero and one below the mark', () => {
    const { entries } = parse({ stan_wody: '0' }, { stan_wody: '-12' })
    expect(entries.map(({ measured }) => measured!.level)).toEqual([0, -12])
  })

  it('leaves out a gauge it cannot place or whose levels make no sense, and says why', () => {
    const { entries, skipped, wrongFields } = parse(
      {},
      { lat: null },
      { lon: '200' },
      { stan_alarmowy: '480' },
      { rzeka: null }
    )
    expect(entries.map(({ id }) => id)).toEqual(['0'])
    expect(skipped).toBe(4)
    expect(wrongFields).toEqual(['lat', 'lon', 'stan_alarmowy', 'rzeka'])
  })

  it('is null for anything but a list', () => {
    for (const raw of [null, {}, { message: 'Błąd' }, 'x']) expect(parseGauges(raw)).toBeNull()
  })
})
