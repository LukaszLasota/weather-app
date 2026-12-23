import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import AirCard from '~/components/place/AirCard.vue'
import { AIR_NOW, airFixture } from '../../air-fixture'
import { expectNoAxeViolations } from '../../axe'

type Props = InstanceType<typeof AirCard>['$props']

const show = (props: Partial<Props> = {}) =>
  mountSuspended(AirCard, {
    props: { air: airFixture(), status: 'ready', utcOffsetSeconds: 3600, ...props },
    attachTo: document.body
  })
const textOf = (wrapper: Awaited<ReturnType<typeof show>>) =>
  wrapper.text().replaceAll('\u00a0', ' ')
const { model, station } = airFixture()

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: AIR_NOW }))
afterEach(async () => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('AirCard', () => {
  it('shows the model and the station apart, each with its index and hour', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await show()
    const text = textOf(wrapper)
    expect(wrapper.get('h2').text()).toBe('Jakość powietrza')
    expect(text).toContain('Zadowalająca')
    expect(text).toContain('indeks europejski: 35')
    expect(wrapper.findAll('dl > div').map((e) => e.text().replaceAll('\u00a0', ' '))).toEqual([
      'Pył PM2,513 µg/m³',
      'Pył PM1017 µg/m³',
      'Dwutlenek azotu7,8 µg/m³',
      'Ozon33 µg/m³'
    ])
    expect(text).toContain('Prognoza modelu na godzinę 13:00.')
    expect(wrapper.get('h3').text()).toBe('Pomiar w pobliżu')
    expect(text).toContain('Bardzo dobry')
    expect(text).toContain('Mielec, ul. Biernackiego, 1,8 km stąd')
    expect(text).toContain('Polski indeks z godziny 12:00.')
    expect(text).toContain('stacje GIOŚ')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('gives the hour of the model in the time of the place', async () => {
    const wrapper = await show({ utcOffsetSeconds: 9 * 3600, air: { model, station: null } })
    expect(textOf(wrapper)).toContain('The model’s forecast for 21:00.')
    await wrapper.setProps({ utcOffsetSeconds: undefined })
    expect(textOf(wrapper)).toContain('The model’s forecast for this hour.')
    wrapper.unmount()
  })

  it('says nothing about a station where there is none', async () => {
    const wrapper = await show({ air: { model, station: null } })
    expect(wrapper.find('h3').exists()).toBe(false)
    expect(textOf(wrapper)).not.toContain('GIOŚ')
    expect(textOf(wrapper)).toContain('Source: the CAMS model, through Open-Meteo.')
    wrapper.unmount()
  })

  it('shows the station without the model, and says what is missing', async () => {
    const wrapper = await show({ air: { model: null, station } })
    expect(textOf(wrapper)).toContain('The air quality forecast could not be loaded.')
    expect(textOf(wrapper)).toContain('Very good')
    expect(wrapper.find('dl').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a dash for a missing amount, and no word for a missing index', async () => {
    const wrapper = await show({
      air: { model: { ...model!, europeanAqi: null, o3: null }, station: null }
    })
    expect(textOf(wrapper)).toContain('European index: —')
    expect(wrapper.findAll('dd').at(-1)!.text()).toBe('—')
    expect(wrapper.find('span.rounded-full').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says when it could not look for newer data', async () => {
    const wrapper = await show()
    expect(textOf(wrapper)).not.toContain('newer data')
    await wrapper.setProps({ stale: true })
    expect(textOf(wrapper)).toContain('We could not check for newer data just now.')
    wrapper.unmount()
  })

  it('is busy while loading, says when it failed, and is absent when off', async () => {
    const wrapper = await show({ air: null, status: 'loading' })
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await wrapper.setProps({ status: 'error' })
    expect(wrapper.find('[aria-busy]').exists()).toBe(false)
    expect(textOf(wrapper)).toContain('The air quality could not be loaded.')
    await expectNoAxeViolations(document.body)
    await wrapper.setProps({ status: 'off' })
    expect(wrapper.find('section').exists()).toBe(false)
    wrapper.unmount()
  })
})
