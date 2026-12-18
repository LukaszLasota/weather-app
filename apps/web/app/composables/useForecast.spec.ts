import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { forecastFixture } from '../../test/forecast-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { clearSharedForecasts, useForecast, type Coordinates } from './useForecast'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const KRAKOW = { latitude: 50.06, longitude: 19.94 }
const LIZBONA = { latitude: 38.72, longitude: -9.14 }

/** Mounts a card using the forecast for `point`; returns its state. */
function card(point: Ref<Coordinates | null>) {
  let state!: ReturnType<typeof useForecast>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useForecast(() => point.value)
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
})
