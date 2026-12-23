import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import PlaceWarnings from '~/components/place/PlaceWarnings.vue'
import type { PlaceWarnings as State } from '~/composables/usePlaceWarnings'
import { expectNoAxeViolations } from '../../axe'
import { KRAKOW_COUNTY, MIELEC_COUNTY, WARNINGS_NOW, warningFixture } from '../../warnings-fixture'

const state = (change: Partial<State> = {}): State => ({
  status: 'ready',
  county: MIELEC_COUNTY,
  warnings: [warningFixture()],
  staleSince: null,
  complete: true,
  now: WARNINGS_NOW,
  ...change
})
const show = (change?: Partial<State>) =>
  mountSuspended(PlaceWarnings, { props: { state: state(change) }, attachTo: document.body })
const at = (hours: number) => new Date(WARNINGS_NOW + hours * 3_600_000).toISOString()

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: WARNINGS_NOW }))
afterEach(async () => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('PlaceWarnings', () => {
  it('names the level, the event and the hours in Polish time, with the text inside', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await show()
    expect(wrapper.get('h2').text()).toBe('Ostrzeżenia meteorologiczne')
    expect(wrapper.get('summary').text()).toMatch(
      /^Ostrzeżenie 2\. stopnia: Silny wiatr\s*do 18:00$/
    )
    expect(wrapper.get('details p').attributes('lang')).toBe('pl')
    const text = wrapper.get('details').text().replaceAll('\u00a0', ' ')
    expect(text).toContain('powiat mielecki')
    expect(text).toContain('prawdopodobieństwo 80%')
    expect(text).toContain('wydane: 10:00')
    expect(text).toContain('IMGW-PIB')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('translates the event; an unknown one stays Polish and is marked so', async () => {
    const wrapper = await show({
      warnings: [
        warningFixture({ from: at(3), to: at(20) }),
        warningFixture({ id: 'Sk2', level: 1, event: 'Trąba powietrzna' })
      ]
    })
    const [first, second] = wrapper.findAll('summary')
    expect(first!.text()).toMatch(/^Level 2 warning: Strong wind\s*from 16:00 to Thu 24, 09:00$/)
    expect(first!.find('[lang="pl"]').exists()).toBe(false)
    expect(second!.get('[lang="pl"]').text()).toBe('Trąba powietrzna')
    wrapper.unmount()
  })

  it('says when there are none, and for which area', async () => {
    const none = await show({ warnings: [] })
    expect(none.text()).toContain('No weather warnings from IMGW (mielecki county).')
    none.unmount()
    const stale = await show({ warnings: [], county: KRAKOW_COUNTY, staleSince: at(-1) })
    expect(stale.text()).toContain(
      'No weather warnings from IMGW (city of Kraków), data from 12:00.'
    )
    stale.unmount()
  })

  it('goes by the time in its state, not by the clock of this computer', async () => {
    vi.setSystemTime(WARNINGS_NOW - 6 * 3_600_000)
    const wrapper = await show()
    expect(wrapper.get('summary').text()).toMatch(/until 18:00$/)
    wrapper.unmount()
  })

  it('says from when the warnings are while IMGW does not answer', async () => {
    const wrapper = await show({ staleSince: at(-1) })
    expect(wrapper.findAll('summary')).toHaveLength(1)
    expect(wrapper.text()).toContain('Warnings as of 12:00. IMGW is not answering')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('never says "none" when they could not be checked, and keeps the known ones', async () => {
    const failed = await show({ status: 'error', county: null, warnings: [] })
    expect(failed.text()).toContain('could not be checked')
    expect(failed.text()).not.toContain('No weather warnings')
    expect(failed.get('a').attributes('href')).toBe('https://meteo.imgw.pl/')
    await expectNoAxeViolations(document.body)
    failed.unmount()
    const kept = await show({ status: 'error' })
    expect(kept.findAll('summary')).toHaveLength(1)
    expect(kept.text()).toContain('could not be checked')
    kept.unmount()
  })

  it('says that one may be missing when some of the list could not be read', async () => {
    const missing = 'Not all of IMGW’s weather warnings could be read'
    const none = await show({ warnings: [], complete: false })
    expect(none.text()).toContain(missing)
    expect(none.text()).not.toContain('No weather warnings')
    expect(none.get('a').attributes('href')).toBe('https://meteo.imgw.pl/')
    await expectNoAxeViolations(document.body)
    none.unmount()
    const old = await show({ complete: false, staleSince: at(-1) })
    expect(old.findAll('summary')).toHaveLength(1)
    expect(old.text()).toContain(missing)
    expect(old.text()).toContain('Warnings as of 12:00.')
    old.unmount()
  })

  it('holds the room while loading, and is absent outside Poland', async () => {
    const loading = await show({ status: 'loading', county: null, warnings: [] })
    expect(loading.find('.animate-pulse').exists()).toBe(true)
    loading.unmount()
    const off = await show({ status: 'off', county: null, warnings: [] })
    expect(off.find('section').exists()).toBe(false)
    off.unmount()
  })
})
