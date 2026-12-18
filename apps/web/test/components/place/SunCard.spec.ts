import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import SunCard from '~/components/place/SunCard.vue'
import { forecastFixture } from '../../forecast-fixture'

describe('SunCard', () => {
  it('shows sunrise, sunset and the length of the day', async () => {
    const day = forecastFixture().daily[0]!
    const wrapper = await mountSuspended(SunCard, { props: { day } })
    expect(wrapper.findAll('dd').map((dd) => dd.text())).toEqual(['07:28', '15:41'])
    expect(wrapper.text()).toContain('Day length: 8 h 13 min')
  })

  it('shows a dash for a missing sunrise (polar night)', async () => {
    const day = { ...forecastFixture().daily[0]!, sunrise: null }
    const wrapper = await mountSuspended(SunCard, { props: { day } })
    expect(wrapper.findAll('dd')[0]!.text()).toBe('—')
    expect(wrapper.text()).toContain('Day length: —')
    expect(wrapper.text()).not.toMatch(/NaN|undefined|null/)
  })
})
