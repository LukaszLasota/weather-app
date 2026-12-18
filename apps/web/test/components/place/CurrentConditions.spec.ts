import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import CurrentConditions from '~/components/place/CurrentConditions.vue'
import { useSettingsStore } from '~/stores/settings'
import { forecastFixture } from '../../forecast-fixture'
import { expectNoAxeViolations } from '../../axe'

afterEach(() => {
  const settings = useSettingsStore()
  settings.temperatureUnit = 'c'
  settings.windUnit = 'kmh'
  document.body.innerHTML = ''
})

const text = (wrapper: { text: () => string }) => wrapper.text().replaceAll('\u00a0', ' ')

describe('CurrentConditions', () => {
  it('shows the temperature, the sky and the details in the chosen units', async () => {
    useSettingsStore().windUnit = 'ms'
    const wrapper = await mountSuspended(CurrentConditions, {
      props: { current: forecastFixture().current },
      attachTo: document.body
    })
    const shown = text(wrapper)
    expect(wrapper.get('h2').text()).toBe('Now')
    expect(shown).toContain('6.8 °C')
    expect(shown).toContain('Partly cloudy')
    expect(shown).toContain('6.7 m/s from the west')
    expect(shown).toContain('gusts up to 14.4 m/s')
    expect(shown).toContain('81%')
    expect(shown).toContain('1009 hPa')
    expect(shown).toContain('0.2 mm')
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('leaves out what is missing instead of printing NaN or undefined', async () => {
    const { current } = forecastFixture((f) => {
      f.current.temperature = null
      f.current.windDirection = null
      f.current.windGusts = null
      f.current.weatherCode = null
    })
    const wrapper = await mountSuspended(CurrentConditions, { props: { current } })
    const shown = text(wrapper)
    expect(shown).not.toMatch(/NaN|undefined|null/)
    expect(shown).toContain('—')
    expect(shown).toContain('24 km/h')
    expect(shown).not.toContain('from the')
    expect(shown).not.toContain('gusts')
    expect(shown).toContain('No weather data')
  })

  it('keeps its headings and labels while loading', async () => {
    const wrapper = await mountSuspended(CurrentConditions, {
      props: { current: null },
      attachTo: document.body
    })
    expect(wrapper.get('h2').text()).toBe('Now')
    expect(wrapper.findAll('dt')).toHaveLength(5)
    expect(wrapper.findAll('[aria-hidden="true"].animate-pulse').length).toBeGreaterThan(5)
    await expectNoAxeViolations(document.body, { isolated: true })
  })
})
