import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { forecastFixture } from '../../test/forecast-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { DATA_REFRESH_MS, DATA_RETRY_MS } from './useApiData'
import { clearSharedForecasts, useForecast, type Coordinates } from './useForecast'
import { TICK_MS } from './useTicks'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const KRAKOW = { latitude: 50.06, longitude: 19.94 }
const LIZBONA = { latitude: 38.72, longitude: -9.14 }

/** Mounts a card using the forecast for `point`; returns its state. */
function card(point: Ref<Coordinates | null>, options?: { refresh: boolean }) {
  let state!: ReturnType<typeof useForecast>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useForecast(() => point.value, options)
        return () => h('div')
      }
    })
  )
  return { ...state, wrapper }
}

const settled = (status: { value: string }) =>
  vi.waitFor(() => expect(status.value).not.toBe('loading'))

beforeEach(() => {
  clearSharedForecasts()
  vi.mocked(apiGet).mockImplementation(async () => forecastFixture())
})

afterEach(() => vi.mocked(apiGet).mockReset())

describe('useForecast', () => {
  it('asks once for a point shown twice', async () => {
    const a = card(ref(KRAKOW))
    const b = card(ref({ ...KRAKOW }))
    await settled(a.status)
    await settled(b.status)
    expect(a.status.value).toBe('ready')
    expect(b.forecast.value).toBe(a.forecast.value)
    expect(apiGet).toHaveBeenCalledTimes(1)
    expect(apiGet).toHaveBeenCalledWith('/api/forecast', { lat: 50.06, lon: 19.94 })
  })

  it('asks again after five minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await settled(card(ref(KRAKOW)).status)
      vi.setSystemTime(Date.now() + 5 * 60_000 + 1)
      await settled(card(ref(KRAKOW)).status)
      expect(apiGet).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps no failure: a retry asks again', async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('unavailable'))
    const a = card(ref(KRAKOW))
    await settled(a.status)
    expect(a.status.value).toBe('error')
    expect(a.failure.value?.kind).toBe('unavailable')
    await a.retry()
    expect(a.status.value).toBe('ready')
    expect(apiGet).toHaveBeenCalledTimes(2)
  })

  it('treats an answer of the wrong shape as a failure', async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ ...forecastFixture(), meta: undefined })
    const a = card(ref(KRAKOW))
    await settled(a.status)
    expect(a.status.value).toBe('error')
    expect(a.failure.value?.kind).toBe('unknown')
  })

  it('drops an answer for a point no longer shown', async () => {
    let answerKrakow!: (value: unknown) => void
    vi.mocked(apiGet).mockImplementation((_path, query) =>
      query?.lat === KRAKOW.latitude
        ? new Promise((resolve) => (answerKrakow = resolve))
        : Promise.resolve(forecastFixture((f) => (f.current.temperature = 15)))
    )
    const point = ref<Coordinates | null>(KRAKOW)
    const a = card(point)
    await nextTick()
    point.value = LIZBONA
    await settled(a.status)
    answerKrakow(forecastFixture((f) => (f.current.temperature = 2)))
    await new Promise((resolve) => setTimeout(resolve))
    expect(a.forecast.value?.current.temperature).toBe(15)
  })

  it('drops an answer that comes after the card is gone', async () => {
    let answer!: (value: unknown) => void
    vi.mocked(apiGet).mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    const a = card(ref(KRAKOW))
    await nextTick()
    a.wrapper.unmount()
    answer(forecastFixture())
    await new Promise((resolve) => setTimeout(resolve))
    expect(a.status.value).toBe('loading')
    expect(a.forecast.value).toBeNull()
  })

  it('waits without a point', async () => {
    const a = card(ref(null))
    await nextTick()
    expect(a.status.value).toBe('loading')
    expect(apiGet).not.toHaveBeenCalled()
  })

  describe('on a page left open', () => {
    const flush = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve()
      await nextTick()
    }
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + TICK_MS)
    const open = () => card(ref(KRAKOW), { refresh: true })

    beforeEach(() => void vi.useFakeTimers({ now: Date.parse('2026-12-17T14:10:00Z') }))
    afterEach(() => void vi.useRealTimers())

    it('asks again every ten minutes, once for all the cards of a place', async () => {
      const [a, b] = [open(), open()]
      await flush()
      expect(apiGet).toHaveBeenCalledTimes(1)
      vi.mocked(apiGet).mockImplementation(async () =>
        forecastFixture((f) => (f.current.temperature = 15))
      )
      await pass(DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2)
      expect(a.forecast.value?.current.temperature).toBe(15)
      expect(b.forecast.value).toBe(a.forecast.value)
      a.wrapper.unmount()
      b.wrapper.unmount()
    })

    it('but not for a card that is not told to', async () => {
      const a = card(ref(KRAKOW))
      await flush()
      await pass(3 * DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(1)
      vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
      await a.retry()
      await pass(3 * DATA_REFRESH_MS)
      expect(apiGet).toHaveBeenCalledTimes(2)
      a.wrapper.unmount()
    })

    it('keeps the last forecast through a failure, and tries again soon', async () => {
      const a = open()
      await flush()
      vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('unavailable'))
      await pass(DATA_REFRESH_MS)
      expect(a.status.value).toBe('ready')
      expect(a.stale.value).toBe(true)
      await pass(DATA_RETRY_MS)
      expect(a.stale.value).toBe(false)
      expect(apiGet).toHaveBeenCalledTimes(3)
      a.wrapper.unmount()
    })

    it('asks soon for a newer one than the old one it was given', async () => {
      vi.mocked(apiGet).mockResolvedValueOnce(forecastFixture((f) => (f.meta.stale = true)))
      const a = open()
      await flush()
      expect(a.stale.value).toBe(true)
      await pass(DATA_RETRY_MS)
      expect(apiGet).toHaveBeenCalledTimes(2)
      expect(a.stale.value).toBe(false)
      a.wrapper.unmount()
    })
  })
})
