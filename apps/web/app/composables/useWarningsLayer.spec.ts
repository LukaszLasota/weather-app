import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { AREAS } from '../../test/map-layers-fixture'
import { WARNINGS_NOW, warningsFixture } from '../../test/warnings-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { WARNINGS_TICK_MS } from './useWarnings'
import { useWarningsLayer } from './useWarningsLayer'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))
vi.mock('~/utils/county-areas', () => ({ loadCountyAreas: () => Promise.resolve(AREAS) }))

beforeEach(() => vi.useFakeTimers({ now: WARNINGS_NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

/** The layer as a page left open shows it. */
async function shown() {
  let layer!: ReturnType<typeof useWarningsLayer>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        layer = useWarningsLayer(
          () => true,
          () => null
        )
        return () => h('div')
      }
    })
  )
  await vi.advanceTimersByTimeAsync(0)
  await nextTick()
  const tones = () => layer.overlay.value?.items.map(({ id, tone }) => [id, tone])
  return { wrapper, layer, tones }
}
const COLOURED = [
  ['1261', 'severe'],
  ['1811', 'severe'],
  ['1465', 'none']
]

it('keeps the last colours, and their age, when newer warnings cannot be had', async () => {
  const last = warningsFixture()
  vi.mocked(apiGet).mockResolvedValueOnce(last)
  vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
  const { wrapper, layer, tones } = await shown()
  expect(tones()).toEqual(COLOURED)
  expect([layer.failed.value, layer.staleSince.value]).toEqual([false, null])

  layer.retry()
  await vi.advanceTimersByTimeAsync(0)
  expect(tones()).toEqual(COLOURED)
  expect([layer.failed.value, layer.staleSince.value]).toEqual([false, last.meteo!.fetchedAt])
  wrapper.unmount()
})

it('draws nothing again while the time goes on and the colours stay', async () => {
  vi.mocked(apiGet).mockResolvedValue(warningsFixture())
  const { wrapper, layer } = await shown()
  const before = [layer.overlay.value, layer.everywhere.value]
  await vi.advanceTimersByTimeAsync(2 * WARNINGS_TICK_MS)
  // The time did go on.
  expect(layer.everywhere.value).not.toBe(before[1])
  expect(layer.overlay.value).toBe(before[0])
  wrapper.unmount()
})

it('has failed when there were none to keep', async () => {
  vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
  const { wrapper, layer, tones } = await shown()
  expect(tones()).toBeUndefined()
  expect([layer.failed.value, layer.staleSince.value]).toEqual([true, null])
  wrapper.unmount()
})
