import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StaleNotice from '~/components/place/StaleNotice.vue'
import { forecastFixture } from '../../forecast-fixture'

afterEach(() => vi.useRealTimers())

describe('StaleNotice', () => {
  it('stays hidden while the data is fresh', async () => {
    const wrapper = await mountSuspended(StaleNotice, { props: { forecast: forecastFixture() } })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('names the time of the older part when the data is stale', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T16:00:00Z'))
    const forecast = forecastFixture((f) => {
      f.meta.stale = true
      f.meta.forecastFetchedAt = '2026-12-17T13:05:00.000Z'
    })
    const wrapper = await mountSuspended(StaleNotice, { props: { forecast } })
    expect(wrapper.get('[role="status"]').text()).toBe(
      'Showing data from 14:05. The source is not responding right now, so we will try to refresh it on your next visit.'
    )
  })

  it('adds the day when the data is from another day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-18T09:00:00Z'))
    const forecast = forecastFixture((f) => (f.meta.stale = true))
    const wrapper = await mountSuspended(StaleNotice, { props: { forecast } })
    expect(wrapper.text()).toContain('from Thu 17, 15:05.')
  })
})
