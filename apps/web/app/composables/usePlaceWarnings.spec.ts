import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, shallowRef } from 'vue'
import {
  KRAKOW_COUNTY,
  MIELEC_COUNTY,
  WARNINGS_NOW,
  warningFixture,
  warningsFixture
} from '../../test/warnings-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import {
  EARLY_WARNINGS_RETRIES,
  WARNINGS_REFRESH_MS,
  WARNINGS_RETRY_MS,
  clearKnownCounties,
  usePlaceWarnings
} from './usePlaceWarnings'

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
  return { at: state.at, points, wrapper }
}

const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve()
  await nextTick()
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
      county: KRAKOW_COUNTY,
      warnings: [warningFixture()],
      staleSince: null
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
    await vi.advanceTimersByTimeAsync(WARNINGS_REFRESH_MS + 2_000)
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
    await vi.advanceTimersByTimeAsync(3 * 60_000 + 1_000)
    expect(calls('/api/warnings')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls('/api/warnings')).toHaveLength(2)
    // A list from the future (a wrong clock here) does not stop it, nor an old one hurry it.
    warnings = () => warningsFixture([], { now: Date.now() + 3_600_000 })
    await vi.advanceTimersByTimeAsync(WARNINGS_RETRY_MS)
    const before = calls('/api/warnings').length
    await vi.advanceTimersByTimeAsync(WARNINGS_REFRESH_MS + 2_000)
    expect(calls('/api/warnings').length).toBeGreaterThan(before)
    wrapper.unmount()
  })

  it('looks again soon after an old list, and says from when it is', async () => {
    warnings = () => warningsFixture([], { stale: true })
    const { at, wrapper } = page(KRAKOW)
    await flush()
    expect(at(KRAKOW)).toMatchObject({ status: 'ready', staleSince: '2026-12-23T11:00:00.000Z' })
    await vi.advanceTimersByTimeAsync(WARNINGS_RETRY_MS * EARLY_WARNINGS_RETRIES)
    expect(calls('/api/warnings')).toHaveLength(1 + EARLY_WARNINGS_RETRIES)
    await vi.advanceTimersByTimeAsync(WARNINGS_RETRY_MS * 3)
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
    await vi.advanceTimersByTimeAsync(WARNINGS_RETRY_MS)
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

  it('keeps the known warnings after a later failure, until they end', async () => {
    const { at, wrapper } = page(KRAKOW)
    await flush()
    warnings = () => Promise.reject(new ApiFailure('network'))
    await vi.advanceTimersByTimeAsync(WARNINGS_REFRESH_MS + 2_000)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [{ id: 'Sk1' }] })
    await vi.advanceTimersByTimeAsync(5 * 3_600_000)
    expect(at(KRAKOW)).toMatchObject({ status: 'error', warnings: [] })
    wrapper.unmount()
  })
})
