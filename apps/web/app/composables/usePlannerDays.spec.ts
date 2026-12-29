import type { AirResponse, ForecastResponse } from '@weatherhub/shared'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import { PLANNER_NOW, plannerAir, plannerForecast } from '../../test/planner-fixture'
import { smogKnown } from '../utils/planner'
import type { DataStatus } from './useApiData'
import { usePlannerDays } from './usePlannerDays'

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: PLANNER_NOW }))
afterEach(() => vi.useRealTimers())

function start() {
  const forecast = shallowRef<ForecastResponse | null>(null)
  const air = shallowRef<AirResponse | null>(null)
  const status = ref<DataStatus>('loading')
  let plan!: ReturnType<typeof usePlannerDays>
  const wrapper = mount({
    setup() {
      plan = usePlannerDays(
        () => forecast.value,
        () => air.value,
        () => status.value
      )
      return () => null
    }
  })
  /** As useApiData does it: what it has first, then how it stands. */
  const airIs = async (now: DataStatus, answer: AirResponse | null = null) => {
    air.value = answer
    status.value = now
    await nextTick()
  }
  return { ...plan, forecast, airIs, stop: () => wrapper.unmount() }
}

describe('usePlannerDays', () => {
  it('waits for the forecast and for the smog', async () => {
    const { days, next, forecast, airIs, stop } = start()
    expect([days.value, next.value]).toEqual([null, null])
    forecast.value = plannerForecast()
    await nextTick()
    expect(days.value).toBeNull()
    await airIs('ready', plannerAir())
    expect(days.value?.map(({ ahead }) => ahead)).toEqual([0, 1, 2])
    expect(next.value).toBe(days.value?.[0])
    stop()
  })

  it('keeps the smog it had until there is news of it', async () => {
    const { next, forecast, airIs, stop } = start()
    forecast.value = plannerForecast()
    await airIs('ready', plannerAir())
    await airIs('loading')
    expect(smogKnown(next.value!)).toBe('all')
    await airIs('error')
    expect(smogKnown(next.value!)).toBe('none')
    await airIs('loading')
    expect(smogKnown(next.value!)).toBe('none')
    await airIs('ready', plannerAir())
    expect(smogKnown(next.value!)).toBe('all')
    stop()
  })

  it('takes no smog of one place for another', async () => {
    const { days, forecast, airIs, stop } = start()
    forecast.value = plannerForecast()
    await airIs('ready', plannerAir())
    forecast.value = null
    await airIs('loading')
    forecast.value = plannerForecast()
    await nextTick()
    expect(days.value).toBeNull()
    await airIs('error')
    expect(smogKnown(days.value![0]!)).toBe('none')
    stop()
  })

  it('takes none of where a place was before it moved', async () => {
    const { days, forecast, airIs, stop } = start()
    forecast.value = plannerForecast()
    await airIs('ready', plannerAir())
    await airIs('loading')
    const { location, ...rest } = plannerForecast()
    forecast.value = { ...rest, location: { ...location, latitude: location.latitude + 1 } }
    await nextTick()
    expect(days.value).toBeNull()
    await airIs('ready', plannerAir())
    expect(smogKnown(days.value![0]!)).toBe('all')
    stop()
  })

  it('has no day when all hours are over', async () => {
    const { days, next, forecast, airIs, stop } = start()
    vi.setSystemTime('2027-04-20T12:00:00Z')
    document.dispatchEvent(new Event('visibilitychange'))
    forecast.value = plannerForecast()
    await airIs('ready', plannerAir())
    expect([days.value, next.value]).toEqual([[], null])
    stop()
  })
})
