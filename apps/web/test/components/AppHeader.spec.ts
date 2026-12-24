import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRuntimeConfig } from '#imports'
import AppHeader from '~/components/layout/AppHeader.vue'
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

  it('has no word about accounts while the site has none', async () => {
    useRuntimeConfig().public.accounts = false
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    expect(wrapper.find('a[href*="account"]').exists()).toBe(false)
    wrapper.unmount()
    useRuntimeConfig().public.accounts = true
  })

  it('has no axe violations', async () => {
    const wrapper = await mountSuspended(AppHeader, { route: '/pl', attachTo: document.body })
    await expectNoAxeViolations(wrapper.element)
    wrapper.unmount()
  })
})
