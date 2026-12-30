import type { ClimateResponse } from '@weatherhub/shared'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref, watch } from 'vue'
import { climateFixture } from '../../test/climate-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { todayOf } from '../utils/climate'
import { DATA_REFRESH_MS, DATA_RETRIES, DATA_RETRY_MS } from './useApiData'
import {
  CLIMATE_POLL_LIMIT_MS,
  CLIMATE_POLL_MS,
  CLIMATE_REFRESH_MS,
  useClimate
} from './useClimate'
import type { Coordinates } from './useForecast'
import { AFTER_COPY_MS } from './useOnline'
import { TICK_MS } from './useTicks'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const KRAKOW = { latitude: 50.06, longitude: 19.94 }

function page(point: Ref<Coordinates | null>, options?: { refresh: boolean }) {
  let state!: ReturnType<typeof useClimate>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useClimate(() => point.value, options)
        return () => h('div')
      }
    })
  )
  return { ...state, wrapper }
}

const preparing = (): ClimateResponse => ({
  ...climateFixture(),
  normals: { status: 'preparing' },
  days: climateFixture().days.map((day) => ({ ...day, normal: null }))
})
const standIn = (): ClimateResponse => ({
  ...climateFixture(),
  normals: {
    status: 'ready',
    source: 'power',
    period: { from: 1991, to: 2020 },
    cell: { latitude: 50, longitude: 20 },
    pending: true
  }
})

/** Lets the mocked request settle. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await nextTick()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(apiGet).mockImplementation(async () => climateFixture())
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

describe('useClimate', () => {
  it('asks for the point once its normals are ready', async () => {
    const state = page(ref(KRAKOW))
    await flush()
    expect(state.status.value).toBe('ready')
    expect(apiGet).toHaveBeenCalledWith(
      '/api/climate',
      { lat: 50.06, lon: 19.94 },
      expect.anything()
    )
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS * 3)
    expect(apiGet).toHaveBeenCalledTimes(1)
  })

  it('asks again while the normals are prepared, keeping the answer on screen', async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(preparing())
      .mockResolvedValueOnce(standIn())
      .mockResolvedValueOnce(climateFixture())
    const state = page(ref(KRAKOW))
    await flush()
    expect(state.climate.value?.normals.status).toBe('preparing')
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS)
    expect(state.status.value).toBe('ready')
    expect(state.climate.value?.normals).toMatchObject({ source: 'power', pending: true })
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS)
    expect(state.climate.value?.normals).toMatchObject({ source: 'era5', pending: false })
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS * 3)
    expect(apiGet).toHaveBeenCalledTimes(3)
  })

  it('stops asking after six minutes and says so, until asked again', async () => {
    vi.mocked(apiGet).mockImplementation(async () => preparing())
    const state = page(ref(KRAKOW))
    await flush()
    expect(state.stalled.value).toBe(false)
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_LIMIT_MS + CLIMATE_POLL_MS * 4)
    const calls = vi.mocked(apiGet).mock.calls.length
    expect(calls).toBe(CLIMATE_POLL_LIMIT_MS / CLIMATE_POLL_MS + 1)
    expect(state.stalled.value).toBe(true)

    vi.mocked(apiGet).mockImplementation(async () => climateFixture())
    state.retry()
    expect(state.stalled.value).toBe(false)
    await flush()
    expect(state.climate.value?.normals.status).toBe('ready')
  })

  it('does not ask again about a limit by itself', async () => {
    vi.mocked(apiGet).mockResolvedValue({
      ...preparing(),
      normals: { status: 'unavailable', retryAt: '2026-12-20T13:05:00.000Z' }
    })
    const state = page(ref(KRAKOW))
    await flush()
    expect(state.climate.value?.normals.status).toBe('unavailable')
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS * 4)
    expect(apiGet).toHaveBeenCalledTimes(1)
  })

  it('reports a failure, and keeps the answer when only a second look fails', async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('unavailable'))
    const failed = page(ref(KRAKOW))
    await flush()
    expect(failed.status.value).toBe('error')
    expect(failed.failure.value?.kind).toBe('unavailable')

    vi.mocked(apiGet).mockReset()
    vi.mocked(apiGet)
      .mockResolvedValueOnce(standIn())
      .mockRejectedValueOnce(new ApiFailure('network'))
      .mockResolvedValueOnce(climateFixture())
    const kept = page(ref(KRAKOW))
    await flush()
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS)
    expect(kept.status.value).toBe('ready')
    expect(kept.climate.value?.normals).toMatchObject({ source: 'power' })
    // The failed look is followed by another one, which brings the ERA5 normals.
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS)
    expect(kept.climate.value?.normals).toMatchObject({ source: 'era5' })
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS * 3)
    expect(apiGet).toHaveBeenCalledTimes(3)
    expect(kept.stalled.value).toBe(false)
  })

  it('without a connection shows what the browser kept, for two days, as old', async () => {
    const kept = climateFixture()
    vi.setSystemTime(Date.parse(kept.meta.recentFetchedAt) + 47 * 3_600_000)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network', null, { kept }))
    const state = page(ref<Coordinates | null>(KRAKOW))
    await flush()
    expect(state.status.value).toBe('ready')
    expect(state.stale.value).toBe(true)
    // Not the day it was kept on.
    expect(todayOf(state.climate.value!)?.date).toBe('2026-12-22')
    vi.mocked(apiGet).mockResolvedValue(climateFixture())
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(state.stale.value).toBe(false)
    state.wrapper.unmount()

    vi.setSystemTime(Date.parse(kept.meta.recentFetchedAt) + 49 * 3_600_000)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network', null, { kept }))
    const later = page(ref<Coordinates | null>(KRAKOW))
    await flush()
    expect(later.status.value).toBe('error')
    expect(later.climate.value).toBeNull()
    later.wrapper.unmount()
  })

  it('shows no copy past its two days on a page left open', async () => {
    const kept = climateFixture()
    vi.setSystemTime(Date.parse(kept.meta.recentFetchedAt) + 47 * 3_600_000)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network', null, { kept }))
    const { climate, status, failure, wrapper } = page(ref(KRAKOW))
    await flush()
    await vi.advanceTimersByTimeAsync(3_600_000 - TICK_MS)
    expect(status.value).toBe('ready')
    await vi.advanceTimersByTimeAsync(2 * TICK_MS)
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('network')
    expect(climate.value).toBeNull()
    wrapper.unmount()
  })

  it('takes no kept answer from before the normals were there', async () => {
    const kept = preparing()
    vi.setSystemTime(Date.parse(kept.meta.recentFetchedAt) + 3_600_000)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network', null, { kept }))
    const { status, failure, wrapper } = page(ref(KRAKOW))
    await flush()
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('network')
    wrapper.unmount()
  })

  it('asks again by itself, a few times, after a copy that came with a network', async () => {
    const kept = climateFixture()
    vi.setSystemTime(Date.parse(kept.meta.recentFetchedAt) + 3_600_000)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network', null, { kept }))
    const { stale, wrapper } = page(ref(KRAKOW))
    await flush()
    await vi.advanceTimersByTimeAsync(AFTER_COPY_MS.at(-1)! * 3)
    expect(apiGet).toHaveBeenCalledTimes(1 + AFTER_COPY_MS.length)
    expect(stale.value).toBe(true)
    wrapper.unmount()
  })

  it('refuses a body of another shape', async () => {
    vi.mocked(apiGet).mockResolvedValueOnce('<!doctype html>')
    const state = page(ref(KRAKOW))
    await flush()
    expect(state.status.value).toBe('error')
  })

  it('asks for a new point at once and stops asking for the old one', async () => {
    vi.mocked(apiGet).mockImplementation(async () => preparing())
    const point = ref<Coordinates | null>(KRAKOW)
    const state = page(point)
    await flush()
    point.value = { latitude: 52.23, longitude: 21.01 }
    await flush()
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/climate',
      { lat: 52.23, lon: 21.01 },
      expect.anything()
    )
    state.wrapper.unmount()
    const calls = vi.mocked(apiGet).mock.calls.length
    await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS * 3)
    expect(vi.mocked(apiGet).mock.calls.length).toBe(calls)
  })

  describe('after days that were old', () => {
    const old = (): ClimateResponse => ({
      ...climateFixture(),
      meta: { recentFetchedAt: new Date(Date.now() - 86_400_000).toISOString(), stale: true }
    })
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + TICK_MS)

    // Far from midnight, when every page that refreshes asks.
    beforeEach(() => vi.setSystemTime(Date.parse('2026-12-17T13:10:00Z')))

    it('asks again in a minute, for the API gets newer ones meanwhile', async () => {
      vi.mocked(apiGet).mockImplementationOnce(async () => old())
      const state = page(ref(KRAKOW))
      await flush()
      expect(state.stale.value).toBe(true)
      await vi.advanceTimersByTimeAsync(DATA_RETRY_MS - 1)
      expect(apiGet).toHaveBeenCalledTimes(1)
      const seen: string[] = []
      vi.mocked(apiGet).mockImplementationOnce(async () => {
        seen.push(state.status.value)
        return climateFixture()
      })
      await pass(1)
      expect(seen).toEqual(['ready'])
      expect(state.stale.value).toBe(false)
      // A page that does not refresh asks for nothing more.
      await pass(2 * CLIMATE_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2)
      state.wrapper.unmount()
    })

    it.each([
      ['stops when they stay old', false],
      ['goes on less often when they stay old, on a page that refreshes', true]
    ])('%s', async (_name, refresh) => {
      vi.mocked(apiGet).mockImplementation(async () => old())
      const state = page(ref(KRAKOW), { refresh })
      await flush()
      for (let i = 1; i <= DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES + (refresh ? 1 : 0))
      expect(state.status.value).toBe('ready')
      expect(state.stale.value).toBe(true)
      state.wrapper.unmount()
    })

    it.each([
      ['on a page that does not refresh', false],
      ['on one that does', true]
    ])('counts them also when they are too old to be shown, %s', async (_name, refresh) => {
      // The clock of the device is hours ahead: nothing it gets is new enough.
      vi.mocked(apiGet).mockImplementation(async () => ({
        ...old(),
        meta: { recentFetchedAt: new Date(Date.now() - 60 * 3_600_000).toISOString(), stale: true }
      }))
      const state = page(ref(KRAKOW), { refresh })
      await flush()
      for (let i = 0; i < 6; i++) await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
      state.wrapper.unmount()
    })

    it('goes on after one try that failed, but not for ever', async () => {
      vi.mocked(apiGet)
        .mockImplementationOnce(async () => old())
        .mockRejectedValueOnce(new ApiFailure('unavailable'))
      const state = page(ref(KRAKOW))
      await flush()
      for (let i = 0; i < 2; i++) await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(3)
      expect(state.stale.value).toBe(false)
      state.wrapper.unmount()

      vi.mocked(apiGet)
        .mockReset()
        .mockImplementationOnce(async () => old())
        .mockRejectedValue(new ApiFailure('unavailable'))
      const failing = page(ref(KRAKOW))
      await flush()
      for (let i = 0; i < 6; i++) await pass(DATA_RETRY_MS)
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2 + DATA_RETRIES)
      expect(failing.status.value).toBe('ready')
      failing.wrapper.unmount()
    })

    it('does not count the looks for the normals', async () => {
      vi.mocked(apiGet).mockImplementation(async () => ({
        ...old(),
        normals: { status: 'preparing' }
      }))
      const state = page(ref(KRAKOW))
      await flush()
      await vi.advanceTimersByTimeAsync(5 * CLIMATE_POLL_MS)
      vi.mocked(apiGet).mockImplementation(async () => old())
      await vi.advanceTimersByTimeAsync(CLIMATE_POLL_MS)
      const calls = vi.mocked(apiGet).mock.calls.length
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls + 1)
      state.wrapper.unmount()
    })

    it('counts anew for another point', async () => {
      vi.mocked(apiGet).mockImplementation(async () => old())
      const point = ref(KRAKOW)
      const state = page(point)
      await flush()
      for (let i = 0; i < 5; i++) await pass(DATA_RETRY_MS)
      point.value = { latitude: 52.23, longitude: 21.01 }
      await flush()
      const calls = vi.mocked(apiGet).mock.calls.length
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls + 1)
      state.wrapper.unmount()
    })

    it('counts anew when someone asks for it', async () => {
      vi.mocked(apiGet).mockImplementation(async () => old())
      const state = page(ref(KRAKOW))
      await flush()
      for (let i = 0; i < 5; i++) await pass(DATA_RETRY_MS)
      state.retry()
      await flush()
      const calls = vi.mocked(apiGet).mock.calls.length
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls + 1)
      state.wrapper.unmount()
    })

    it('counts anew after an answer that was not old', async () => {
      const state = page(ref(KRAKOW), { refresh: true })
      const answer = (one: () => ClimateResponse) =>
        vi.mocked(apiGet).mockImplementationOnce(async () => one())
      vi.mocked(apiGet).mockReset()
      const fresh = (): ClimateResponse => ({
        ...climateFixture(),
        meta: { recentFetchedAt: new Date().toISOString(), stale: false }
      })
      for (const one of [old, old, old, fresh, old, fresh]) answer(one)
      state.retry()
      await flush()
      for (let i = 0; i < 3; i++) await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(4)
      await pass(CLIMATE_REFRESH_MS)
      expect(state.stale.value).toBe(true)
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(6)
      expect(state.stale.value).toBe(false)
      state.wrapper.unmount()
    })
  })

  describe('on a page left open', () => {
    // 14:10 in Kraków, five minutes after the answer was fetched.
    const NOW = Date.parse('2026-12-17T13:10:00Z')
    const HOUR = 3_600_000
    const open = () => page(ref(KRAKOW), { refresh: true })
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + TICK_MS)
    const fetchedNow = (change: Partial<ClimateResponse> = {}): ClimateResponse => ({
      ...climateFixture(),
      meta: { recentFetchedAt: new Date().toISOString(), stale: false },
      ...change
    })

    beforeEach(() => {
      vi.setSystemTime(NOW)
      vi.mocked(apiGet).mockImplementation(async () => fetchedNow())
    })

    it('asks again every hour, showing the last answer meanwhile', async () => {
      const state = open()
      await flush()
      await vi.advanceTimersByTimeAsync(CLIMATE_REFRESH_MS - TICK_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      const seen: string[] = []
      vi.mocked(apiGet).mockImplementationOnce(async () => {
        seen.push(state.status.value)
        return fetchedNow()
      })
      await pass(0)
      expect(seen).toEqual(['ready'])
      expect(apiGet).toHaveBeenCalledTimes(2)
      state.wrapper.unmount()
      await pass(CLIMATE_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2)
    })

    it("asks at the place's midnight, when every date moves", async () => {
      vi.setSystemTime(Date.parse('2026-12-17T22:50:00Z'))
      const state = open()
      await flush()
      await vi.advanceTimersByTimeAsync(10 * 60_000 - TICK_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      await pass(0)
      expect(apiGet).toHaveBeenCalledTimes(2)
      state.wrapper.unmount()
    })

    it('asks when the limit on new normals ends', async () => {
      const retryAt = new Date(NOW + 20 * 60_000).toISOString()
      vi.mocked(apiGet).mockResolvedValueOnce(
        fetchedNow({ normals: { status: 'unavailable', retryAt } })
      )
      const state = open()
      await flush()
      await vi.advanceTimersByTimeAsync(20 * 60_000 - TICK_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      await pass(0)
      expect(state.climate.value?.normals.status).toBe('ready')
      state.wrapper.unmount()
    })

    it('waits while hidden, and asks at once when seen', async () => {
      const state = open()
      await flush()
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      await pass(2 * CLIMATE_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      hidden.mockRestore()
      document.dispatchEvent(new Event('visibilitychange'))
      expect(apiGet).toHaveBeenCalledTimes(2)
      state.wrapper.unmount()
    })

    it('keeps the days through failures, says so, and drops them after two days', async () => {
      const state = open()
      await flush()
      expect(state.stale.value).toBe(false)
      vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
      await pass(CLIMATE_REFRESH_MS)
      expect(state.status.value).toBe('ready')
      expect(state.stale.value).toBe(true)
      for (let i = 1; i < DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
      await pass(DATA_RETRY_MS)
      const calls = vi.mocked(apiGet).mock.calls.length
      expect(calls).toBe(2 + DATA_RETRIES)
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls)
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls + 1)
      await pass(48 * HOUR)
      expect(state.status.value).toBe('error')
      expect(state.climate.value).toBeNull()
      expect(state.failure.value?.kind).toBe('unavailable')
      state.wrapper.unmount()
    })

    it('tries again by itself after a failure, no sooner than a refusal says', async () => {
      vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('rate_limited', 240))
      const state = open()
      await flush()
      expect(state.status.value).toBe('error')
      await vi.advanceTimersByTimeAsync(240_000 - TICK_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      await pass(0)
      expect(state.status.value).toBe('ready')
      state.wrapper.unmount()
    })

    it('drops the days once they are too old, also while a refusal holds', async () => {
      const state = open()
      await flush()
      vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
      await pass(47 * HOUR)
      vi.mocked(apiGet).mockRejectedValue(new ApiFailure('rate_limited', 7200))
      await pass(DATA_REFRESH_MS)
      expect(state.status.value).toBe('ready')
      const calls = vi.mocked(apiGet).mock.calls.length
      await pass(HOUR)
      expect(state.status.value).toBe('error')
      expect(state.climate.value).toBeNull()
      expect(state.failure.value?.kind).toBe('rate_limited')
      expect(apiGet).toHaveBeenCalledTimes(calls)
      state.wrapper.unmount()
    })

    it('keeps saying so while more tries fail, ever less often', async () => {
      vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
      const state = open()
      await flush()
      const seen = new Set<string>()
      watch(state.status, (now) => seen.add(now), { flush: 'sync' })
      for (let i = 1; i <= DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2 + DATA_RETRIES)
      expect(state.status.value).toBe('error')
      expect(seen.size).toBe(0)
      state.wrapper.unmount()
    })

    it('looks for normals that took too long now and then, one look at a time', async () => {
      vi.mocked(apiGet).mockImplementation(async () =>
        fetchedNow({ normals: { status: 'preparing' } })
      )
      const state = open()
      await flush()
      await vi.advanceTimersByTimeAsync(CLIMATE_POLL_LIMIT_MS + CLIMATE_POLL_MS)
      expect(state.stalled.value).toBe(true)
      const calls = vi.mocked(apiGet).mock.calls.length
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(calls + 1)
      expect(state.stalled.value).toBe(true)
      vi.mocked(apiGet).mockImplementation(async () => fetchedNow())
      await pass(DATA_REFRESH_MS)
      expect(state.stalled.value).toBe(false)
      expect(state.climate.value?.normals.status).toBe('ready')
      state.wrapper.unmount()
    })
  })
})
