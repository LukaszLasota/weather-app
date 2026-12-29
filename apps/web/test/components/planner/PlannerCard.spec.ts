import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import PlannerCard from '~/components/planner/PlannerCard.vue'
import { PLANNER_NOW, plannerAir, plannerForecast } from '../../planner-fixture'
import { expectNoAxeViolations } from '../../axe'

const to = '/pl/place/3094802-krakow/planner'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: PLANNER_NOW })
  await useNuxtApp().$i18n.setLocale('pl')
})
afterEach(async () => {
  vi.useRealTimers()
  await useNuxtApp().$i18n.setLocale('en')
})

const show = (props: Partial<InstanceType<typeof PlannerCard>['$props']> = {}) =>
  mountSuspended(PlannerCard, {
    attachTo: document.body,
    props: { forecast: plannerForecast(), air: plannerAir(), airStatus: 'ready', to, ...props }
  })

describe('the card of the best hours', () => {
  it('waits for the forecast and the smog, with the way to the planner there already', async () => {
    const card = await show({ forecast: null, air: null, airStatus: 'loading' })
    expect(card.get('section').attributes('aria-busy')).toBe('true')
    expect(card.get('h2').text()).toBe('Kiedy najlepiej wyjść?')
    expect(card.get('a').attributes('href')).toBe(to)
    await card.setProps({ forecast: plannerForecast() })
    expect(card.findAll('li')).toHaveLength(0)
    await card.setProps({ air: plannerAir(), airStatus: 'ready' })
    expect(card.get('section').attributes('aria-busy')).toBe('false')
    expect(card.get('h2').text()).toBe('Kiedy dziś najlepiej?')
    expect(card.findAll('li')).toHaveLength(5)
    expect(card.text()).not.toContain('smogu')
    await expectNoAxeViolations(document.body)
    card.unmount()
  })

  it('says when it knows nothing of the smog', async () => {
    const card = await show({ air: null, airStatus: 'error' })
    expect(card.findAll('li')).toHaveLength(5)
    expect(card.text()).toContain('Nie mamy teraz prognozy smogu. Oceniamy samą pogodę.')
    card.unmount()
  })

  it('says when some of its hours have none', async () => {
    const air = plannerAir()
    const card = await show({ air: { ...air, hours: air.hours.slice(0, 4) } })
    expect(card.text()).toContain('Dla części godzin nie mamy prognozy smogu.')
    card.unmount()
  })

  it('says when all hours of the forecast are over', async () => {
    vi.setSystemTime('2027-04-20T12:00:00Z')
    const card = await show()
    expect(card.get('h2').text()).toBe('Kiedy najlepiej wyjść?')
    expect(card.text()).toContain('Ta prognoza już się skończyła.')
    expect(card.findAll('li')).toHaveLength(0)
    expect(card.get('section').attributes('aria-busy')).toBe('false')
    card.unmount()
  })
})
