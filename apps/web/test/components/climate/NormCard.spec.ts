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
      '8.4 °C, warmer than usual. Usually 2.7 °C, in 8 years out of 10 between -3.4 °C and 8.7 °C, record 13.3 °C in 2019.'
    )
    const days = wrapper.findAll('li').filter((li) => li.find(':scope > .sr-only').exists())
    expect(days).toHaveLength(8)
    expect(text(days[1]!.get('.sr-only'))).toBe(
      'Monday 21 December: high 9.4 °C, usually 2.6 °C, warmer than in 9 years out of 10'
    )
    expect(days[1]!.findAll('span[aria-hidden] span').map((s) => text(s))).toEqual([
      '+6.8 °C',
      'very warm'
    ])
    await expectNoAxeViolations(wrapper.element, { isolated: true })
  })

  it('says from when the days are, when newer ones could not be had', async () => {
    const fresh = await mountSuspended(NormCard, { props: props() })
    expect(text(fresh)).not.toContain('Newer')
    const wrapper = await mountSuspended(NormCard, { props: props({ stale: true }) })
    expect(text(wrapper)).toMatch(/Data from [^.]*15:00/)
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
    // On the user's own clock: 13:05 UTC is 08:05 in the tests' New York.
    expect(text(limited)).toContain('The normal will be available after 08:05')
  })

  it('stops waiting when the normals take longer than the page asks, and offers to check again', async () => {
    const wrapper = await mountSuspended(NormCard, {
      props: props({ climate: without({ status: 'preparing' }), stalled: true }),
      attachTo: document.body
    })
    expect(wrapper.get('section').attributes('aria-busy')).toBe('false')
    expect(text(wrapper)).toContain('Preparing the normal is taking longer than usual.')
    const button = wrapper.findAll('button').find((b) => b.text() === 'Check again')!
    await button.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await expectNoAxeViolations(wrapper.element, { isolated: true })
  })

  it("says so when today's high is missing", async () => {
    const climate = climateFixture()
    const today = climate.days[30]!
    climate.days[30] = { ...today, actual: { ...today.actual, temperatureMax: null } }
    const wrapper = await mountSuspended(NormCard, { props: props({ climate }) })
    expect(text(wrapper)).toContain("No data for today's high yet.")
  })

  describe('announces how the normals change, not the first answer', () => {
    const standIn = (pending: boolean): ClimateResponse => ({
      ...climateFixture(),
      normals: {
        status: 'ready',
        source: 'power',
        period: { from: 1991, to: 2020 },
        cell: { latitude: 50, longitude: 20 },
        pending
      }
    })
    const steps = async (...answers: ClimateResponse[]) => {
      const wrapper = await mountSuspended(NormCard, { props: props({ climate: answers[0]! }) })
      const said = [text(wrapper.get('p[role="status"]'))]
      for (const climate of answers.slice(1)) {
        await wrapper.setProps({ climate })
        said.push(text(wrapper.get('p[role="status"]')))
      }
      return said
    }

    it('final normals at once: nothing', async () => {
      expect(await steps(climateFixture())).toEqual([''])
    })

    it('prepared, then a stand-in, then ERA5', async () => {
      expect(
        await steps(without({ status: 'preparing' }), standIn(true), climateFixture())
      ).toEqual([
        'Preparing the normal for this place.',
        expect.stringContaining('A first normal from NASA POWER'),
        'The normal is ready.'
      ])
    })

    it('a stand-in, then ERA5', async () => {
      expect(await steps(standIn(true), climateFixture())).toEqual(['', 'The normal is ready.'])
    })

    it('a stand-in that stays: no "ready"', async () => {
      expect(await steps(standIn(true), standIn(false))).toEqual([
        '',
        expect.stringContaining('the more precise ERA5 normal is not available right now')
      ])
    })

    it('another place starts afresh', async () => {
      const elsewhere = climateFixture()
      elsewhere.location = { ...elsewhere.location, latitude: 52.2, longitude: 21 }
      expect(await steps(standIn(true), elsewhere)).toEqual(['', ''])
    })
  })

  it('offers a retry after a failure, and no link', async () => {
    const wrapper = await mountSuspended(NormCard, {
      props: props({ climate: null, status: 'error', failure: new ApiFailure('network') }),
      attachTo: document.body
    })
    expect(wrapper.get('[role="alert"]').text()).toContain('The climate data could not be loaded')
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    // The button goes away with the message; focus stays on the card.
    expect(document.activeElement).toBe(wrapper.get('section').element)
    expect(wrapper.find('a').exists()).toBe(false)
  })
})
