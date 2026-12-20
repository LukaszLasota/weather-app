import type { ClimateResponse } from '@weatherhub/shared'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import NormCard from '~/components/climate/NormCard.vue'
import { ApiFailure } from '~/utils/api'
import { climateFixture } from '../../climate-fixture'
import { expectNoAxeViolations } from '../../axe'

const props = (change: Partial<InstanceType<typeof NormCard>['$props']> = {}) => ({
  climate: climateFixture() as ClimateResponse | null,
  status: 'ready' as const,
  climateLink: '/en/place/3094802/climate',
  ...change
})
const text = (wrapper: { text(): string }) => wrapper.text().replaceAll('\u00a0', ' ')
const without = (normals: ClimateResponse['normals']): ClimateResponse => ({
  ...climateFixture(),
  normals,
  days: climateFixture().days.map((day) => ({ ...day, normal: null }))
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('NormCard', () => {
  it("shows today's high on the band of its normal, and the week", async () => {
    const wrapper = await mountSuspended(NormCard, { props: props(), attachTo: document.body })
    expect(text(wrapper)).toContain("Today's high8.4 °C")
    expect(text(wrapper)).toContain('Warmer than usual.')
    expect(wrapper.get('[role="img"]').attributes('aria-label')?.replaceAll('\u00a0', ' ')).toBe(
      '8.4 °C, warmer than usual. Usually 2.7 °C, in 9 years out of 10 between -3.4 °C and 8.7 °C, record 13.3 °C in 2019.'
    )
    const days = wrapper.findAll('li[aria-label]')
    expect(days).toHaveLength(8)
    expect(days[1]!.attributes('aria-label')?.replaceAll('\u00a0', ' ')).toBe(
      'Monday 21 December: high 9.4 °C, usually 2.6 °C, warmer than in 9 years out of 10'
    )
    expect(days[1]!.findAll('span span').map((s) => text(s))).toEqual(['+6.8 °C', 'very warm'])
    await expectNoAxeViolations(wrapper.element, { isolated: true })
  })

  it('marks a NASA POWER stand-in', async () => {
    const climate: ClimateResponse = {
      ...climateFixture(),
      normals: {
        status: 'ready',
        source: 'power',
        period: { from: 1991, to: 2020 },
        cell: { latitude: 50, longitude: 20 },
        pending: false
      }
    }
    const wrapper = await mountSuspended(NormCard, { props: props({ climate }) })
    expect(text(wrapper)).toContain('approximate')
    expect(text(wrapper)).toContain('the more precise ERA5 normal is not available right now')
  })

  it('waits for normals being prepared, and gives the time of a limit', async () => {
    const preparing = await mountSuspended(NormCard, {
      props: props({ climate: without({ status: 'preparing' }) }),
      attachTo: document.body
    })
    expect(preparing.get('section').attributes('aria-busy')).toBe('true')
    expect(text(preparing)).toContain('Preparing the normal for this place')
    expect(preparing.find('[role="img"]').exists()).toBe(false)
    await expectNoAxeViolations(preparing.element, { isolated: true })

    const limited = await mountSuspended(NormCard, {
      props: props({
        climate: without({ status: 'unavailable', retryAt: '2026-12-20T13:05:00.000Z' })
      })
    })
    // 13:05 UTC is 14:05 in Kraków.
    expect(text(limited)).toContain('The normal will be available after')
    expect(text(limited)).toContain('14:05')
  })

  it('offers a retry after a failure, and no link', async () => {
    const wrapper = await mountSuspended(NormCard, {
      props: props({ climate: null, status: 'error', failure: new ApiFailure('network') })
    })
    expect(wrapper.get('[role="alert"]').text()).toContain('The climate data could not be loaded')
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(wrapper.find('a').exists()).toBe(false)
  })
})
