import type { ClimateResponse } from '@weatherhub/shared'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { climateFixture } from '../../test/climate-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { CLIMATE_POLL_LIMIT_MS, CLIMATE_POLL_MS, useClimate } from './useClimate'
import type { Coordinates } from './useForecast'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const KRAKOW = { latitude: 50.06, longitude: 19.94 }

function page(point: Ref<Coordinates | null>) {
  let state!: ReturnType<typeof useClimate>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useClimate(() => point.value)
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
})
