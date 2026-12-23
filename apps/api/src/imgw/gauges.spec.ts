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
      latitude: 50.2789,
      longitude: 21.4303,
      warningLevel: 480,
      alarmLevel: 650,
      measured: { level: 232, at: new Date('2026-12-23T13:50:00Z') }
    })
  })

  it('leaves out gauges without levels, and finds nothing wrong with them', () => {
    const result = parseGauges(recorded)!
    expect(result.entries).toHaveLength(
      recorded.filter((entry) => entry.stan_ostrzegawczy && entry.stan_alarmowy).length
    )
    expect(result.entries.length).toBeLessThan(recorded.length)
    expect(result).toMatchObject({ skipped: 0, partial: 0, wrongFields: [] })
  })

  it('keeps a gauge whose measurement is missing or unreadable, and tells these apart', () => {
    const silent = parse({ stan_wody: null, stan_wody_data_pomiaru: null }, { stan_wody: '' })
    const unreadable = parse(
      { stan_wody: 'b/d' },
      // A number, where it was always text: the format changed.
      { stan_wody: 232 },
      { stan_wody_data_pomiaru: '2026-13-01 10:00:00' },
      { stan_wody_data_pomiaru: '2026-02-29 10:00:00' }
    )
    for (const { entries, skipped } of [silent, unreadable]) {
      expect(new Set(entries.map(({ measured }) => measured))).toEqual(new Set([null]))
      expect(skipped).toBe(0)
    }
    expect(silent).toMatchObject({ partial: 0, wrongFields: [] })
    expect(unreadable).toMatchObject({ partial: 4, wrongFields: ['stan_wody'] })
  })

  it('takes a level no river here can have for none', () => {
    const { entries, partial } = parse(
      { stan_wody: '99999' },
      { stan_wody: '-9999' },
      { stan_wody: '3000' }
    )
    expect(entries.map(({ measured }) => measured?.level)).toEqual([undefined, undefined, 3000])
    expect(partial).toBe(2)
  })

  it('keeps a gauge without a river', () => {
    const { entries } = parse({ rzeka: '-' }, { rzeka: null }, { rzeka: ' Wisła ' })
    expect(entries.map(({ river }) => river)).toEqual([null, null, 'Wisła'])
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
      { stacja: '' }
    )
    expect(entries.map(({ id }) => id)).toEqual(['0'])
    expect(skipped).toBe(4)
    expect(wrongFields).toEqual(['lat', 'lon', 'stan_alarmowy', 'stacja'])
  })

  it('counts levels it cannot read, unlike none', () => {
    const { entries, skipped, wrongFields } = parse(
      { stan_ostrzegawczy: null, stan_alarmowy: null },
      { stan_ostrzegawczy: '480', stan_alarmowy: '' },
      { stan_ostrzegawczy: 480, stan_alarmowy: 650 }
    )
    expect(entries).toEqual([])
    expect(skipped).toBe(1)
    expect(wrongFields).toEqual(['stan_ostrzegawczy', 'stan_alarmowy'])
    expect(parseGauges(['x', null, {}])).toMatchObject({ entries: [], skipped: 3 })
  })

  it('is null for anything but a list', () => {
    for (const raw of [null, {}, { message: 'Błąd' }, 'x']) expect(parseGauges(raw)).toBeNull()
  })
})
