import type { ClimateYear } from '@weatherhub/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { ARCHIVE_YEAR_FIELDS } from '../open-meteo/mappers.js'
import { type OpenMeteoClient, UpstreamError } from '../open-meteo/open-meteo.client.js'
import {
  ARCHIVE_CELLS,
  type ArchiveResult,
  NIGHT_ARCHIVE_CALLS,
  archiveLine,
  fillArchive,
  normalsAfter
} from './archive-fill.js'
import { CELL_COST } from './climate-preparer.js'
import type { ClimateCell } from './climate-normals.store.js'
import type { ClimateYearsStore } from './climate-years.store.js'
import type { DailyValues } from './normals.js'
import { FILL_WAITS, PatientArchive } from './patient-archive.js'

const NOW = Date.parse('2026-12-23T01:30:00Z')
const warsaw = { latitude: 52.25, longitude: 21 }
const krakow = { latitude: 50, longitude: 20 }
const wroclaw = { latitude: 51, longitude: 17 }

function days(start: string, end: string): DailyValues[] {
  const out: DailyValues[] = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000)
    out.push({
      date: new Date(t).toISOString().slice(0, 10),
      temperatureMax: 12,
      temperatureMin: 4,
      temperatureMean: 8,
      precipitation: 1,
      snowfall: null
    })
  return out
}

/** The table, in memory. */
class FakeStore {
  readonly rows = new Map<string, Map<number, ClimateYear>>()
  private of(cell: ClimateCell) {
    const key = `${cell.latitude}:${cell.longitude}`
    if (!this.rows.has(key)) this.rows.set(key, new Map())
    return this.rows.get(key)!
  }
  years = (cell: ClimateCell) => Promise.resolve([...this.of(cell).values()])
  save = vi.fn((cell: ClimateCell, years: readonly ClimateYear[]) => {
    for (const year of years) this.of(cell).set(year.year, year)
    return Promise.resolve()
  })
  count = (cell: ClimateCell) => this.of(cell).size
}

let now: number
let store: FakeStore
let archiveDaily: ReturnType<typeof vi.fn<OpenMeteoClient['archiveDaily']>>
const sleep = vi.fn((ms: number) => {
  now += ms
  return Promise.resolve()
})
beforeEach(() => {
  now = NOW
  store = new FakeStore()
  sleep.mockClear()
  archiveDaily = vi.fn<OpenMeteoClient['archiveDaily']>((_lat, _lon, start, end) =>
    Promise.resolve(days(start, end))
  )
})
const run = (cells: ClimateCell[], lastYear = 1951, maxCalls?: number) =>
  fillArchive(
    new PatientArchive({ archiveDaily }, () => now, sleep, FILL_WAITS),
    store as unknown as ClimateYearsStore,
    cells,
    lastYear,
    maxCalls
  )

describe('fillArchive', () => {
  it('adds every year of each cell, five a call, and has nothing to do after that', async () => {
    const result = await run([warsaw, krakow])
    expect(result).toMatchObject({ status: 'done', ready: 2, cells: 2, added: 24, incomplete: 0 })
    expect(archiveDaily.mock.calls.slice(0, 3)).toEqual([
      [52.25, 21, '1940-01-01', '1944-12-31', ARCHIVE_YEAR_FIELDS],
      [52.25, 21, '1945-01-01', '1949-12-31', ARCHIVE_YEAR_FIELDS],
      [52.25, 21, '1950-01-01', '1951-12-31', ARCHIVE_YEAR_FIELDS]
    ])
    expect(store.count(warsaw)).toBe(12)
    expect(archiveLine(result)).toBe('archive 2 of 2 cells, 24 years added')

    archiveDaily.mockClear()
    expect(await run([warsaw, krakow])).toMatchObject({ ready: 2, added: 0, calls: 0 })
    expect(archiveDaily).not.toHaveBeenCalled()
  })

  it('keeps no year that would not parse when read back', async () => {
    archiveDaily.mockImplementationOnce((_lat, _lon, start, end) =>
      Promise.resolve(
        days(start, end).map((day) =>
          day.date === '1941-07-10' ? { ...day, date: '1941-13-10', temperatureMax: 40 } : day
        )
      )
    )
    expect(await run([warsaw])).toMatchObject({ ready: 0, added: 11, incomplete: 1 })
    expect((await store.years(warsaw)).map(({ year }) => year)).not.toContain(1941)
    // The next night asks for it alone.
    archiveDaily.mockClear()
    expect(await run([warsaw])).toMatchObject({ ready: 1, added: 1, incomplete: 0 })
    expect(archiveDaily.mock.calls.map((call) => call[2])).toEqual(['1941-01-01'])
  })

  it('stops at the calls of a night, and goes on from there the next one', async () => {
    // A call of five years is 52.2, so two fit.
    const first = await run([warsaw, krakow], 1951, 110)
    expect(first).toMatchObject({ status: 'done', ready: 0, added: 10 })
    expect(first.calls).toBeLessThanOrEqual(110)
    archiveDaily.mockClear()
    const second = await run([warsaw, krakow], 1951, 110)
    expect(archiveDaily.mock.calls[0]!.slice(2, 4)).toEqual(['1950-01-01', '1951-12-31'])
    expect(second).toMatchObject({ ready: 1, added: 7 })
  })

  it('takes three cities from 1940 to 2025 a night', async () => {
    const cells = ARCHIVE_CELLS.slice(0, 4)
    const result = await run([...cells], 2025)
    expect(result).toMatchObject({ status: 'done', ready: 3, cells: 4 })
    expect(result.calls).toBeLessThanOrEqual(NIGHT_ARCHIVE_CALLS)
  }, 20_000)

  it('waits for a full hour, and stops when the day is full', async () => {
    archiveDaily.mockRejectedValueOnce(new BudgetExhaustedError(new Date(NOW + 30 * 60_000)))
    expect(await run([warsaw])).toMatchObject({ status: 'done', ready: 1 })
    expect(sleep).toHaveBeenCalledWith(30 * 60_000)

    archiveDaily
      .mockResolvedValueOnce(days('1940-01-01', '1944-12-31'))
      .mockRejectedValueOnce(new BudgetExhaustedError(new Date(now + 20 * 3_600_000)))
    const closed = await run([krakow])
    // What came before the end is kept.
    expect(closed).toMatchObject({ status: 'closed', ready: 0, added: 5 })
    expect(archiveLine(closed)).toBe('archive 0 of 1 cells, 5 years added, stopped (budget)')
  })

  it('tries a failed call once more, leaves the cell to the next night, and gives up on the second', async () => {
    const down = new UpstreamError('unavailable')
    archiveDaily.mockRejectedValueOnce(down)
    expect(await run([warsaw])).toMatchObject({ status: 'done', ready: 1 })

    archiveDaily.mockRejectedValueOnce(down).mockRejectedValueOnce(down)
    const one = await run([krakow, wroclaw])
    expect(one).toMatchObject({ status: 'done', ready: 1, added: 12, failed: 1 })
    expect(archiveLine(one)).toBe('archive 1 of 2 cells, 12 years added, 1 failed (UpstreamError)')
    expect(store.count(krakow)).toBe(0)

    store.rows.clear()
    archiveDaily.mockRejectedValue(down)
    const failed = await run([warsaw, krakow, wroclaw])
    expect(failed).toMatchObject({ status: 'failed', ready: 0, error: 'UpstreamError' })
    expect(archiveDaily.mock.calls.at(-1)!.slice(0, 2)).toEqual([krakow.latitude, krakow.longitude])
    expect(archiveLine(failed)).toBe(
      'archive 0 of 3 cells, 0 years added, 2 failed (UpstreamError)'
    )
  })

  it('keeps the good years of a call, and does not call a cell with a poor one ready', async () => {
    archiveDaily.mockImplementationOnce((_lat, _lon, start, end) =>
      Promise.resolve(
        days(start, end).map((day) =>
          day.date.startsWith('1941') ? { ...day, precipitation: null } : day
        )
      )
    )
    const result = await run([warsaw, krakow])
    expect(result).toMatchObject({ status: 'done', ready: 1, added: 23, incomplete: 1 })
    expect(archiveLine(result)).toBe('archive 1 of 2 cells, 23 years added, 1 incomplete')
    archiveDaily.mockClear()
    // Only that year is asked for again.
    expect(await run([warsaw, krakow])).toMatchObject({ ready: 2, added: 1 })
    expect(archiveDaily.mock.calls.map((call) => call.slice(2, 4))).toEqual([
      ['1941-01-01', '1941-12-31']
    ])
  })
})

it('normalsAfter leaves the normals what the archive did not take of the night', () => {
  const after = (calls: number, status: ArchiveResult['status'] = 'done', maxCells = 5) =>
    normalsAfter(
      { status, ready: 0, cells: 21, added: 0, incomplete: 0, failed: 0, calls },
      maxCells
    )
  expect(after(0)).toBe(5)
  expect(after(0, 'done', 2)).toBe(2)
  expect(after(0, 'done', 0)).toBe(0)
  expect(after(NIGHT_ARCHIVE_CALLS - CELL_COST)).toBe(1)
  expect(after(NIGHT_ARCHIVE_CALLS - CELL_COST + 1)).toBe(0)
  // By hand, with more calls than a night has.
  expect(after(NIGHT_ARCHIVE_CALLS + 500)).toBe(0)
  expect(after(0, 'closed')).toBe(0)
  expect(after(0, 'failed')).toBe(0)
})

it('ARCHIVE_CELLS has one cell for each city of the map, the biggest first', () => {
  expect(ARCHIVE_CELLS).toHaveLength(21)
  expect(ARCHIVE_CELLS[0]).toEqual(warsaw)
})
