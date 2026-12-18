import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import DailyForecast from '~/components/place/DailyForecast.vue'
import { useSettingsStore } from '~/stores/settings'
import { forecastFixture } from '../../forecast-fixture'
import { expectNoAxeViolations } from '../../axe'

afterEach(() => {
  useSettingsStore().temperatureUnit = 'c'
  document.body.innerHTML = ''
})

const rows = (wrapper: { findAll: (s: string) => { length: number }[] }) =>
  wrapper.findAll('li:not([aria-hidden])')

describe('DailyForecast', () => {
  it('lists 16 days with a sentence for screen readers', async () => {
    const { daily } = forecastFixture()
    const wrapper = await mountSuspended(DailyForecast, {
      props: { days: daily, today: '2026-12-17' },
      attachTo: document.body
    })
    const items = wrapper.findAll('li:not([aria-hidden])')
    expect(items).toHaveLength(16)
    expect(items[0]!.get('.sr-only').text().replaceAll('\u00a0', ' ')).toBe(
      'Today: Overcast, -4° to 7°, precipitation 0 mm, wind up to 24 km/h.'
    )
    expect(items[1]!.get('.sr-only').text()).toMatch(/^Friday 18 December: Rain, /)
    expect(items[1]!.text()).toContain('Fri 18')
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('draws every range on one scale', async () => {
    // Coldest night -4 °C, warmest day 7 °C: 11 degrees across the track.
    const { daily } = forecastFixture()
    const wrapper = await mountSuspended(DailyForecast, { props: { days: daily } })
    const bars = wrapper.findAll<HTMLElement>('[data-bar]')
    expect(bars).toHaveLength(16)
    const style = (i: number) => bars[i]!.element.style
    // Day 1: -4 to 7, the whole track.
    expect(style(0).left).toBe('0%')
    expect(style(0).width).toBe('100%')
    // Day 2: -3 to 6.
    expect(parseFloat(style(1).left)).toBeCloseTo((1 / 11) * 100)
    expect(parseFloat(style(1).width)).toBeCloseTo((9 / 11) * 100)
    expect(rows(wrapper)).toHaveLength(16)
  })

  it('colours a day that stays at freezing as cold', async () => {
    const { daily } = forecastFixture((f) => {
      f.daily[0]!.temperatureMax = 0.3
      f.daily[1]!.temperatureMax = 0.6
    })
    const wrapper = await mountSuspended(DailyForecast, { props: { days: daily } })
    const bars = wrapper.findAll('[data-bar]')
    expect(bars[0]!.classes()).toContain('bg-accent')
    expect(bars[1]!.classes()).toContain('bg-warm')
  })

  it('judges freezing by the high as shown in °F', async () => {
    useSettingsStore().temperatureUnit = 'f'
    const { daily } = forecastFixture((f) => {
      // 33 °F and 32 °F as shown.
      f.daily[0]!.temperatureMax = 0.3
      f.daily[1]!.temperatureMax = 0
    })
    const wrapper = await mountSuspended(DailyForecast, { props: { days: daily } })
    const bars = wrapper.findAll('[data-bar]')
    expect(bars[0]!.classes()).toContain('bg-warm')
    expect(bars[1]!.classes()).toContain('bg-accent')
  })

  it('draws no bar for a day without a low', async () => {
    const { daily } = forecastFixture((f) => (f.daily[3]!.temperatureMin = null))
    const wrapper = await mountSuspended(DailyForecast, { props: { days: daily } })
    const items = wrapper.findAll('li:not([aria-hidden])')
    expect(items[3]!.find('[data-bar]').exists()).toBe(false)
    expect(items[3]!.text()).toContain('—')
    expect(wrapper.findAll('[data-bar]')).toHaveLength(15)
  })

  it('follows the temperature unit', async () => {
    useSettingsStore().temperatureUnit = 'f'
    const { daily } = forecastFixture()
    const wrapper = await mountSuspended(DailyForecast, { props: { days: daily } })
    const first = wrapper.findAll('li:not([aria-hidden])')[0]!
    expect(first.text()).toContain('25°')
    expect(first.text()).toContain('45°')
  })

  it('shows 16 placeholder rows while loading', async () => {
    const wrapper = await mountSuspended(DailyForecast, { props: { days: null } })
    expect(wrapper.findAll('li[aria-hidden]')).toHaveLength(17)
    expect(wrapper.get('h2').text()).toBe('16-day forecast')
  })
})
