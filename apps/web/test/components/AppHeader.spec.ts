import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import AppHeader from '~/components/layout/AppHeader.vue'
import { LAST_PLACE_KEY } from '~/stores/places'
import { useSettingsStore } from '~/stores/settings'
import { expectNoAxeViolations } from '../axe'

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')

beforeEach(async () => {
  localStorage.clear()
  await useNuxtApp().$i18n.setLocale('pl')
})
afterEach(async () => {
  document.body.innerHTML = ''
  const settings = useSettingsStore()
  settings.temperatureUnit = 'c'
  settings.windUnit = 'kmh'
  settings.theme = 'system'
  await useNuxtApp().$i18n.setLocale('en')
})

describe('AppHeader', () => {
  it('opens the units menu from the keyboard, changes a unit and gives focus back', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    const trigger = wrapper.get<HTMLButtonElement>('button[aria-haspopup="dialog"]')
    // The accessible name holds the visible text (WCAG 2.5.3).
    expect(trigger.text()).toBe('°C · km/h')
    expect(trigger.attributes('aria-label')).toBe('Jednostki: °C · km/h')

    // A native button in the tab order: browsers open it with Enter and Space
    // (happy-dom does not simulate that activation, so the test clicks).
    expect(trigger.element.tagName).toBe('BUTTON')
    expect(trigger.attributes('tabindex')).toBeUndefined()
    trigger.element.focus()
    await trigger.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()!.getAttribute('aria-label')).toBe('Jednostki')
    await expectNoAxeViolations(document.body)

    // Arrow keys move through a radio group and select (Reka UI roving focus).
    const celsius = dialog()!.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')!
    celsius.focus()
    celsius.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await vi.waitFor(() => expect(useSettingsStore().temperatureUnit).toBe('f'))
    expect(trigger.attributes('aria-label')).toBe('Jednostki: °F · km/h')

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(document.activeElement).toBe(trigger.element)
    wrapper.unmount()
  })

  it('links to the same page in the other language', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    const link = wrapper.get('a[hreflang]')
    expect(link.attributes('href')).toBe('/en')
    expect(link.attributes('hreflang')).toBe('en-GB')
    // Visible "EN" first, then its meaning, read in English.
    expect(link.text()).toBe('EN, English version')
    expect(link.get('span').attributes('lang')).toBe('en-GB')
    wrapper.unmount()
  })

  it('toggles the dark theme as a pressed button', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    const toggle = wrapper.get('button[aria-pressed]')
    expect(toggle.attributes('aria-label')).toBe('Tryb ciemny')
    const before = toggle.attributes('aria-pressed')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).not.toBe(before)
    wrapper.unmount()
  })

  it.each([
    ['/pl/place/3094802-krakow', 'Prognoza'],
    ['/pl/place/3094802-krakow/planner', 'Planer'],
    ['/pl/planner', 'Planer'],
    ['/pl/place/3094802-krakow/climate', 'Klimat'],
    ['/pl/climate/compare', 'Klimat']
  ])('marks one page of the menu as this one: %s', async (route, name) => {
    const newValue = JSON.stringify({
      slug: '3094802-krakow',
      id: 3094802,
      names: { pl: 'Kraków' },
      latitude: 50.06,
      longitude: 19.94
    })
    // For the store made now, and for the one another test made.
    localStorage.setItem(LAST_PLACE_KEY, newValue)
    window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue }))
    const wrapper = await mountSuspended(AppHeader, { route, attachTo: document.body })
    const link = (text: string) => wrapper.findAll('nav a').find((one) => one.text() === text)!
    await vi.waitFor(() => expect(link('Prognoza')).toBeDefined())
    expect(wrapper.findAll('nav a[aria-current="page"]').map((one) => one.text())).toEqual([name])
    expect(link('Planer').attributes('href')).toBe('/pl/place/3094802-krakow/planner')
    // On a phone, which has no "Planner", the eye finds it under "Forecast".
    expect(link('Prognoza').classes('max-lg:bg-accent-soft')).toBe(name === 'Planer')
    wrapper.unmount()
    localStorage.removeItem(LAST_PLACE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue: null }))
  })

  it('leads to a page to pick a place when none was viewed', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    const links = wrapper.findAll('nav a').map((one) => [one.text(), one.attributes('href')])
    expect(links).toContainEqual(['Planer', '/pl/planner'])
    expect(links.map(([text]) => text)).not.toContain('Prognoza')
    wrapper.unmount()
  })

  it('has no axe violations', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    await expectNoAxeViolations(wrapper.element)
    wrapper.unmount()
  })
})
