import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import RiverCard from '~/components/place/RiverCard.vue'
import { expectNoAxeViolations } from '../../axe'
import { RIVERS_NOW, gaugeFixture } from '../../rivers-fixture'

type Props = InstanceType<typeof RiverCard>['$props']

const show = (props: Partial<Props> = {}) =>
  mountSuspended(RiverCard, {
    props: { gauge: gaugeFixture(), status: 'ready', ...props },
    slots: { default: () => 'the warnings' },
    attachTo: document.body
  })
const textOf = (wrapper: Awaited<ReturnType<typeof show>>) =>
  wrapper.text().replaceAll('\u00a0', ' ')
const reading = (change: Partial<NonNullable<ReturnType<typeof gaugeFixture>['reading']>>) => ({
  gauge: gaugeFixture({ reading: { ...gaugeFixture().reading!, ...change } })
})

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: RIVERS_NOW }))
afterEach(async () => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('RiverCard', () => {
  it('shows the level, its two marks, the change and the time in Poland', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await show()
    const text = textOf(wrapper)
    expect(wrapper.get('h2').text()).toBe('Stan wody w pobliżu')
    expect(text).toContain('Wisłoka')
    expect(text).toContain('wodowskaz Mielec 2, 1,2 km stąd')
    expect(text).toContain('232 cm')
    expect(text).toContain('poniżej stanu ostrzegawczego')
    expect(text).toContain('Opada: o 18 cm mniej niż dobę temu')
    expect(wrapper.findAll('dl > div').map((e) => e.text().replaceAll('\u00a0', ' '))).toEqual([
      'Stan ostrzegawczy480 cm',
      'Stan alarmowy650 cm'
    ])
    expect(text).toContain('Pomiar: 12:40.')
    expect(text).toContain('a nie głębokość wody')
    expect(text).toContain('IMGW-PIB')
    expect(text).toContain('the warnings')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it.each([
    [12, 'Rising: 12 cm higher than a day ago'],
    [3, 'Little change since yesterday (+3 cm)'],
    [0, 'Little change since yesterday (0 cm)'],
    [-5, 'Little change since yesterday (-5 cm)']
  ])('puts a change of %i cm into words', async (change24h, words) => {
    const wrapper = await show(reading({ change24h }))
    expect(textOf(wrapper)).toContain(words)
    wrapper.unmount()
  })

  it('says nothing of the change when it is not known', async () => {
    const wrapper = await show(reading({ change24h: null }))
    expect(textOf(wrapper)).not.toMatch(/Rising|Falling|Little change/)
    expect(textOf(wrapper)).toContain('232 cm')
    wrapper.unmount()
  })

  it('names the state in words, not only by colour', async () => {
    for (const [state, words] of [
      ['warning', 'at the warning level'],
      ['alarm', 'at the alarm level']
    ] as const) {
      const wrapper = await show(reading({ state, level: 700 }))
      expect(textOf(wrapper)).toContain(words)
      await expectNoAxeViolations(document.body)
      wrapper.unmount()
    }
  })

  it('tells a silent gauge, no gauge and a failure apart, and keeps the warnings in each', async () => {
    const cases: [Partial<Props>, string][] = [
      [{ gauge: gaugeFixture({ reading: null }) }, 'The gauge has given no current measurement.'],
      [{ gauge: null }, 'Within 20 km there is no gauge'],
      [{ gauge: null, status: 'error' }, 'The water level could not be loaded.']
    ]
    for (const [props, words] of cases) {
      const wrapper = await show(props)
      expect(textOf(wrapper)).toContain(words)
      expect(textOf(wrapper)).toContain('the warnings')
      expect(textOf(wrapper)).not.toContain('232')
      wrapper.unmount()
    }
  })

  it('is absent where there is nothing to ask for', async () => {
    const wrapper = await show({ gauge: null, status: 'off' })
    expect(wrapper.find('section').exists()).toBe(false)
    wrapper.unmount()
  })
})
