import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, shallowRef } from 'vue'
import {
  KRAKOW_COUNTY,
  MIELEC_COUNTY,
  WARNINGS_NOW,
  droughtFixture,
  riseFixture,
  warningFixture,
  warningsFixture
} from '../../test/warnings-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { clearKnownCounties, usePlaceWarnings } from './usePlaceWarnings'
import {
  EARLY_WARNINGS_RETRIES,
  WARNINGS_REFRESH_MS,
  WARNINGS_RETRY_MS,
  WARNINGS_TICK_MS
} from './useWarnings'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const KRAKOW = { latitude: 50.06, longitude: 19.94 }
const MIELEC = { latitude: 50.29, longitude: 21.42 }
const OSTRAVA = { latitude: 49.82, longitude: 18.26 }
const LISBON = { latitude: 38.72, longitude: -9.13 }

let warnings: () => unknown
let counties: (lat: string) => unknown

function page(...start: { latitude: number; longitude: number }[]) {
  const points = shallowRef(start)
  let state!: ReturnType<typeof usePlaceWarnings>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = usePlaceWarnings(() => points.value)
        return () => h('div')
      }
    })
  )
  return { at: state.at, riversAt: state.riversAt, points, wrapper }
}

const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve()
  await nextTick()
}
/** Lets `ms` pass, and the page see it. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + WARNINGS_TICK_MS)
/** An answer that comes when the test says so; like the real one, it fails when aborted. */
function held() {
  let give!: (body: unknown) => void
  const answer = new Promise((resolve) => (give = resolve))
  return { answer, give }
}
const calls = (path: string) => vi.mocked(apiGet).mock.calls.filter(([p]) => p === path)

beforeEach(() => {
  vi.useFakeTimers({ now: WARNINGS_NOW })
  clearKnownCounties()
  warnings = () => warningsFixture()
  counties = (lat) => ({
    counties: lat
      .split(',')
      .map((l) => ({ '50.06': KRAKOW_COUNTY, '50.29': MIELEC_COUNTY })[l] ?? null)
  })
  vi.mocked(apiGet).mockImplementation(async (path, query) =>
    path === '/api/counties' ? counties(String(query.lat)) : warnings()
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(apiGet).mockReset()
})

describe('usePlaceWarnings', () => {
  it('finds the warnings of each place with one request for all counties', async () => {
    const { at, wrapper } = page(KRAKOW, MIELEC, OSTRAVA, LISBON)
    expect(at(KRAKOW)).toMatchObject({ status: 'loading', warnings: [] })
    expect(at(LISBON).status).toBe('off')
    await flush()
    expect(at(KRAKOW)).toEqual({
      status: 'ready',
      complete: true,
      county: KRAKOW_COUNTY,
      warnings: [warningFixture()],
      staleSince: null,
      now: WARNINGS_NOW
    })
    expect(at(MIELEC).county).toEqual(MIELEC_COUNTY)
    expect(at(OSTRAVA).status).toBe('off')
    expect(at(null).status).toBe('off')
    expect(calls('/api/counties')).toHaveLength(1)
    expect(calls('/api/counties')[0]![1]).toEqual({
      lat: '50.06,50.29,49.82',
      lon: '19.94,21.42,18.26'
    })
    wrapper.unmount()
  })

  it('asks for nothing without a place near Poland', async () => {
    const { points, at, wrapper } = page(LISBON)
    await flush()
    expect(apiGet).not.toHaveBeenCalled()
    points.value = [KRAKOW]
    await flush()
    expect(at(KRAKOW).status).toBe('ready')
    wrapper.unmount()
  })

  it('looks again every ten minutes, without the counties it knows, until unmounted', async () => {
    const { at, wrapper } = page(KRAKOW)
    await flush()
    warnings = () => warningsFixture([], { now: Date.now() })
    await pass(WARNINGS_REFRESH_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    expect(calls('/api/counties')).toHaveLength(1)
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [] })
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(WARNINGS_REFRESH_MS * 2)
    expect(calls('/api/warnings')).toHaveLength(2)
  })

  it('plans the next look by the age of the list', async () => {
    // Fetched seven minutes before the page asked.
    warnings = () => warningsFixture([], { now: WARNINGS_NOW - 7 * 60_000 })
    const { wrapper } = page(KRAKOW)
    await flush()
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    expect(calls('/api/warnings')).toHaveLength(1)
    // A list from the future (a wrong clock here) does not stop it.
    warnings = () => warningsFixture([], { now: Date.now() + 3_600_000 })
    await vi.advanceTimersByTimeAsync(WARNINGS_TICK_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    await pass(WARNINGS_REFRESH_MS)
    expect(calls('/api/warnings')).toHaveLength(3)
    wrapper.unmount()
  })

  it('looks again soon after an old list, and says from when it is', async () => {
    warnings = () => warningsFixture([], { stale: true })
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', staleSince: '2026-12-23T11:00:00.000Z' })
    for (let i = 0; i < EARLY_WARNINGS_RETRIES; i++) await pass(WARNINGS_RETRY_MS)
    expect(calls('/api/warnings')).toHaveLength(1 + EARLY_WARNINGS_RETRIES)
    await pass(WARNINGS_RETRY_MS * 3)
    expect(calls('/api/warnings')).toHaveLength(1 + EARLY_WARNINGS_RETRIES)
    wrapper.unmount()
  })

  it.each([
    ['the request fails', () => Promise.reject(new ApiFailure('unavailable'))],
    ['only the weather list is missing', () => ({ ...warningsFixture(), meteo: null })],
    ['the answer is not ours', () => '<html>']
  ])('never says "none" when %s, and looks again in a minute', async (_, answer) => {
    warnings = answer
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [] })
    warnings = () => warningsFixture()
    await pass(WARNINGS_RETRY_MS)
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [{ id: 'Sk1' }] })
    wrapper.unmount()
  })

  it('is an error when the counties cannot be had', async () => {
    counties = () => Promise.reject(new ApiFailure('network'))
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'error', county: null, warnings: [] })
    expect(at(LISBON).status).toBe('off')
    wrapper.unmount()
  })

  it('shows the warnings of the places it knows when a new one has no county', async () => {
    const { points, at, wrapper } = page(KRAKOW)
    await flush()
    const storm = warningFixture({ id: 'new', event: 'Burze' })
    warnings = () => warningsFixture([storm], { now: Date.now() })
    counties = () => {
      throw new ApiFailure('unavailable')
    }
    points.value = [KRAKOW, MIELEC]
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [storm] })
    expect(at(MIELEC)).toMatchObject({ status: 'error', county: null, warnings: [] })
    // It asks for the missing one again soon, not in ten minutes.
    counties = () => ({ counties: [MIELEC_COUNTY] })
    await pass(WARNINGS_RETRY_MS)
    expect(at(MIELEC)).toMatchObject({ status: 'ready', county: MIELEC_COUNTY })
    wrapper.unmount()
  })

  it('waits for the county of a new place, whatever became of the last ones', async () => {
    counties = () => Promise.reject(new ApiFailure('network'))
    const { points, at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW).status).toBe('error')
    const slow = held()
    counties = () => slow.answer
    points.value = [MIELEC]
    await flush()
    expect(at(MIELEC).status).toBe('loading')
    slow.give({ counties: [MIELEC_COUNTY] })
    await flush()
    expect(at(MIELEC).status).toBe('ready')
    wrapper.unmount()
  })

  it('looks again when the list gets old, also when a county cannot be had', async () => {
    const { points, at, wrapper } = page(KRAKOW)
    await flush()
    counties = () => Promise.reject(new ApiFailure('unavailable'))
    points.value = [KRAKOW, MIELEC]
    await flush()
    for (let i = 0; i < EARLY_WARNINGS_RETRIES; i++) await pass(WARNINGS_RETRY_MS)
    const storm = warningFixture({ id: 'new' })
    warnings = () => warningsFixture([storm], { now: Date.now() })
    // The list in hand is as old as the page.
    await pass(WARNINGS_NOW + WARNINGS_REFRESH_MS - Date.now())
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [storm] })
    wrapper.unmount()
  })

  it('keeps saying there are none while it looks again in time', async () => {
    warnings = () => warningsFixture([])
    const { at, wrapper } = page(KRAKOW)
    await flush()
    const slow = held()
    warnings = () => slow.answer
    await pass(WARNINGS_REFRESH_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [] })
    wrapper.unmount()
  })

  it('knows when some of the list could not be read', async () => {
    warnings = () => {
      const { meteo, hydro } = warningsFixture([])
      return { meteo: { ...meteo!, complete: false }, hydro }
    }
    const { at, riversAt, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', complete: false })
    expect(riversAt(KRAKOW)).toMatchObject({ status: 'ready', complete: true })
    wrapper.unmount()
  })

  it('does not say there are none by a list from before a long sleep', async () => {
    warnings = () => warningsFixture([])
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [] })
    const slow = held()
    warnings = () => slow.answer
    vi.setSystemTime(WARNINGS_NOW + 8 * 3_600_000)
    await vi.advanceTimersByTimeAsync(WARNINGS_TICK_MS)
    expect(at(KRAKOW)).toMatchObject({ status: 'loading', warnings: [] })
    slow.give(warningsFixture([], { now: Date.now() }))
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [] })
    wrapper.unmount()
  })

  it('keeps the known warnings after a later failure, until they end', async () => {
    const { at, wrapper } = page(KRAKOW)
    await flush()
    warnings = () => Promise.reject(new ApiFailure('network'))
    await pass(WARNINGS_REFRESH_MS)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [{ id: 'Sk1' }] })
    // An answer without the weather list does not empty it either.
    warnings = () => ({ ...warningsFixture([], { now: Date.now() }), meteo: null })
    await pass(WARNINGS_RETRY_MS)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [{ id: 'Sk1' }] })
    await pass(5 * 3_600_000)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [] })
    wrapper.unmount()
  })

  it('drops a warning when it ends, without asking', async () => {
    const soon = new Date(WARNINGS_NOW + 60_000).toISOString()
    warnings = () => warningsFixture([warningFixture({ to: soon })])
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW).warnings).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(at(KRAKOW)).toMatchObject({ warnings: [], now: WARNINGS_NOW + 60_000 })
    expect(calls('/api/warnings')).toHaveLength(1)
    wrapper.unmount()
  })

  it('goes by the time of the list when the clock of this computer is wrong', async () => {
    // Six hours ahead, the warning would have ended; behind, it would not have begun.
    for (const ahead of [6, -6]) {
      vi.setSystemTime(WARNINGS_NOW + ahead * 3_600_000)
      const { at, wrapper } = page(KRAKOW)
      await flush()
      expect(at(KRAKOW)).toMatchObject({ warnings: [{ id: 'Sk1' }], now: WARNINGS_NOW })
      await vi.advanceTimersByTimeAsync(WARNINGS_TICK_MS)
      expect(at(KRAKOW).now).toBe(WARNINGS_NOW + WARNINGS_TICK_MS)
      wrapper.unmount()
    }
  })

  it('keeps what it found about the clock when an old list comes', async () => {
    // Two hours ahead: an old list alone would look right, and the warning ended.
    vi.setSystemTime(WARNINGS_NOW + 2 * 3_600_000)
    const ends = new Date(WARNINGS_NOW + 3_600_000).toISOString()
    warnings = () => warningsFixture([warningFixture({ to: ends })])
    const { at, wrapper } = page(KRAKOW)
    await flush()
    warnings = () => {
      const { meteo, hydro } = warningsFixture([warningFixture({ to: ends })])
      return { meteo: { ...meteo!, stale: true }, hydro }
    }
    await pass(WARNINGS_REFRESH_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    expect(at(KRAKOW)).toMatchObject({ warnings: [{ id: 'Sk1' }] })
    expect(at(KRAKOW).staleSince).not.toBeNull()
    wrapper.unmount()
  })

  it('looks again when the clock is set back', async () => {
    vi.setSystemTime(WARNINGS_NOW + 6 * 3_600_000)
    const { at, wrapper } = page(KRAKOW)
    await flush()
    vi.setSystemTime(WARNINGS_NOW)
    await vi.advanceTimersByTimeAsync(WARNINGS_TICK_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    expect(at(KRAKOW).now).toBe(WARNINGS_NOW + WARNINGS_TICK_MS)
    wrapper.unmount()
  })

  it('does not ask again while an answer is on its way', async () => {
    const { wrapper } = page(KRAKOW)
    await flush()
    const slow = held()
    warnings = () => slow.answer
    await pass(WARNINGS_REFRESH_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    await pass(3 * WARNINGS_TICK_MS)
    expect(calls('/api/warnings')).toHaveLength(2)
    wrapper.unmount()
  })

  it('asks for nothing while hidden, and at once when seen again after a while', async () => {
    const { at, wrapper } = page(KRAKOW)
    await flush()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await pass(8 * 3_600_000)
    expect(calls('/api/warnings')).toHaveLength(1)
    hidden.mockReturnValue(false)
    const slow = held()
    warnings = () => slow.answer
    document.dispatchEvent(new Event('visibilitychange'))
    // Until the answer, the old warning stays: not "none" by a list eight hours old.
    expect(at(KRAKOW).warnings.map(({ id }) => id)).toEqual(['Sk1'])
    await pass(WARNINGS_TICK_MS)
    expect(at(KRAKOW).warnings.map(({ id }) => id)).toEqual(['Sk1'])
    slow.give(warningsFixture([warningFixture({ id: 'new' }, Date.now())], { now: Date.now() }))
    await flush()
    expect(at(KRAKOW).warnings.map(({ id }) => id)).toEqual(['new'])
    // Seen again soon after, it has nothing to ask for.
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(calls('/api/warnings')).toHaveLength(2)
    wrapper.unmount()
    vi.setSystemTime(Date.now() + 8 * 3_600_000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(calls('/api/warnings')).toHaveLength(2)
  })

  it('knows a place abroad before the warnings come', async () => {
    const list = held()
    warnings = () => list.answer
    const { at, wrapper } = page(OSTRAVA)
    // As a page reads it: it must hear of the county.
    const status = computed(() => at(OSTRAVA).status)
    expect(status.value).toBe('loading')
    await flush()
    expect(status.value).toBe('off')
    wrapper.unmount()
  })

  it('drops the answers for a place left meanwhile, and for a page left', async () => {
    const [first, second] = [held(), held()]
    warnings = () => first.answer
    const { at, points, wrapper } = page(KRAKOW)
    await flush()
    warnings = () => second.answer
    points.value = [MIELEC]
    await flush()
    const signals = () => vi.mocked(apiGet).mock.calls.map(([, , signal]) => signal!.aborted)
    expect(signals()).toEqual([true, true, false, false])
    first.give(warningsFixture([warningFixture({ id: 'late' })]))
    await flush()
    expect(at(MIELEC)).toMatchObject({ status: 'loading', warnings: [] })
    second.give(warningsFixture())
    await flush()
    expect(at(MIELEC)).toMatchObject({ status: 'ready', warnings: [{ id: 'Sk1' }] })

    const last = held()
    warnings = () => last.answer
    points.value = [KRAKOW]
    await flush()
    wrapper.unmount()
    expect(signals().at(-1)).toBe(true)
  })

  it('is loading, not failed, for the next place after a failure', async () => {
    warnings = () => Promise.reject(new ApiFailure('network'))
    const { at, points, wrapper } = page(KRAKOW)
    await flush()
    const next = held()
    warnings = () => next.answer
    points.value = [MIELEC]
    await flush()
    expect(at(MIELEC).status).toBe('loading')
    wrapper.unmount()
  })

  it('takes no counties it did not ask for', async () => {
    counties = () => ({ counties: [KRAKOW_COUNTY] })
    const { at, wrapper } = page(KRAKOW, MIELEC)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'error', county: null })
    wrapper.unmount()
  })

  it('gives the river warnings of the voivodeship, from the same answer', async () => {
    warnings = () => warningsFixture([], { rivers: [droughtFixture(), riseFixture()] })
    const { riversAt, wrapper } = page(KRAKOW, MIELEC, OSTRAVA)
    expect(riversAt(KRAKOW).status).toBe('loading')
    await flush()
    expect(riversAt(KRAKOW)).toMatchObject({
      status: 'ready',
      voivodeship: '12',
      now: WARNINGS_NOW
    })
    expect(riversAt(KRAKOW).warnings.map(({ id }) => id)).toEqual(['Krakowie-7', 'Krakowie-3'])
    expect(riversAt(MIELEC)).toMatchObject({ status: 'ready', voivodeship: '18', warnings: [] })
    expect(riversAt(OSTRAVA).status).toBe('off')
    expect(riversAt(null).status).toBe('off')
    expect(calls('/api/warnings')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the two lists apart: one missing is an error only for its own', async () => {
    warnings = () => ({ ...warningsFixture(), hydro: null })
    const { at, riversAt, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', warnings: [{ id: 'Sk1' }] })
    expect(riversAt(KRAKOW)).toMatchObject({ status: 'error', warnings: [] })
    // It looks again soon for the missing one, and keeps what it knows of the other.
    warnings = () => ({ ...warningsFixture([], { rivers: [riseFixture()] }), meteo: null })
    await pass(WARNINGS_RETRY_MS)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [{ id: 'Sk1' }] })
    expect(riversAt(KRAKOW)).toMatchObject({ status: 'ready', warnings: [{ id: 'Krakowie-7' }] })
    wrapper.unmount()
  })

  it('asks once for a place that has more than one tile, whatever the order', async () => {
    const { at, points, wrapper } = page(KRAKOW, MIELEC, KRAKOW)
    await flush()
    expect(calls('/api/counties')).toEqual([
      ['/api/counties', { lat: '50.06,50.29', lon: '19.94,21.42' }, expect.anything()]
    ])
    points.value = [MIELEC, KRAKOW]
    await flush()
    expect(calls('/api/warnings')).toHaveLength(1)
    expect(at(KRAKOW).warnings).toHaveLength(1)
    wrapper.unmount()
  })
})
