import { mockComponent, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import HourlySection from '~/components/place/HourlySection.vue'
import { forecastFixture } from '../../forecast-fixture'
import { expectNoAxeViolations } from '../../axe'

afterEach(() => {
  document.body.innerHTML = ''
})

// ECharts draws on a canvas, which happy-dom does not have; the chart's
// option is tested in app/utils/hourly-chart.spec.ts.
mockComponent('HourlyChart', {
  props: ['hours', 'utcOffsetSeconds', 'description'],
  template:
    '<div data-chart :data-hours="hours.length" :data-offset="utcOffsetSeconds" :data-description="description" />'
})

const nb = (text: string) => text.replaceAll('\u00a0', ' ')

describe('HourlySection', () => {
  it('sums up the 48 hours and shows them as a table on request', async () => {
    const { hourly } = forecastFixture()
    const wrapper = await mountSuspended(HourlySection, {
      props: { hours: hourly, utcOffsetSeconds: 32_400, placeName: 'Kraków' },
      attachTo: document.body
    })
    expect(wrapper.get('h2').text()).toBe('Next 48 hours')
    expect(nb(wrapper.get('p').text())).toBe(
      'From 5 °C (Thu 17, 15:00) to 9 °C (Thu 17, 19:00), 0 mm of precipitation in total.'
    )
    // The chart gets the place's offset, to put "now" on the place's hour.
    await vi.waitFor(() => expect(wrapper.find('[data-chart]').exists()).toBe(true))
    const chart = wrapper.get('[data-chart]')
    expect(chart.attributes('data-hours')).toBe('48')
    expect(chart.attributes('data-offset')).toBe('32400')
    expect(nb(chart.attributes('data-description')!)).toBe(
      'Next 48 hours. From 5 °C (Thu 17, 15:00) to 9 °C (Thu 17, 19:00), 0 mm of precipitation in total.'
    )

    const button = wrapper.get('button')
    const region = wrapper.get('[role="region"]')
    expect(button.text()).toBe('Show as a table')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(button.attributes('aria-controls')).toBe(region.attributes('id'))
    expect(region.isVisible()).toBe(false)

    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.text()).toBe('Hide the table')
    expect(region.isVisible()).toBe(true)
    expect(wrapper.get('caption').text()).toBe('Hourly forecast: Kraków')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(48)
    expect(nb(rows[0]!.text())).toMatch(/^Thu 17 15:00\s*5 °C\s*0 mm\s*10%\s*15 km\/h$/)
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('shows a dash for a missing hour in the table', async () => {
    const { hourly } = forecastFixture((f) => {
      f.hourly[0]!.temperature = null
      f.hourly[0]!.precipitation = null
    })
    const wrapper = await mountSuspended(HourlySection, {
      props: { hours: hourly }
    })
    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')
    expect(cells[0]!.text()).toBe('—')
    expect(cells[1]!.text()).toBe('—')
    expect(wrapper.text()).not.toMatch(/NaN|undefined/)
  })

  it('waits for the forecast with placeholders and a disabled button', async () => {
    const wrapper = await mountSuspended(HourlySection, {
      props: { hours: null },
      attachTo: document.body
    })
    expect(wrapper.find('[data-chart]').exists()).toBe(false)
    expect(wrapper.findAll('.animate-pulse').length).toBeGreaterThan(0)
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    await expectNoAxeViolations(document.body, { isolated: true })
  })
})
