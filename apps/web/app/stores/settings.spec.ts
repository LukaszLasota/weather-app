import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useNuxtApp } from '#imports'
import { SETTINGS_KEY, useSettingsStore } from './settings'

function prefersDark(matches: boolean) {
  const listeners: ((event: { matches: boolean }) => void)[] = []
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches,
        media: query,
        addEventListener: (_: string, fn: (event: { matches: boolean }) => void) =>
          listeners.push(fn),
        removeEventListener: () => {}
      }) as unknown as MediaQueryList
  )
  return (next: boolean) => listeners.forEach((fn) => fn({ matches: next }))
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  setActivePinia(createPinia())
})

describe('useSettingsStore', () => {
  it('starts metric and follows the system theme', () => {
    prefersDark(false)
    const settings = useSettingsStore()
    expect(settings.temperatureUnit).toBe('c')
    expect(settings.windUnit).toBe('kmh')
    expect(settings.theme).toBe('system')
    expect(settings.isDark).toBe(false)
  })

  it('reads saved settings and ignores ones of another shape', () => {
    prefersDark(false)
    localStorage.setItem(SETTINGS_KEY, '{"temperatureUnit":"f","windUnit":"ms","theme":"dark"}')
    expect(useSettingsStore()).toMatchObject({ temperatureUnit: 'f', windUnit: 'ms', isDark: true })

    setActivePinia(createPinia())
    localStorage.setItem(SETTINGS_KEY, '{"temperatureUnit":"k","windUnit":"ms","theme":"dark"}')
    expect(useSettingsStore()).toMatchObject({ temperatureUnit: 'c', windUnit: 'kmh' })
  })

  it('saves a changed unit', async () => {
    prefersDark(false)
    const settings = useSettingsStore()
    settings.temperatureUnit = 'f'
    settings.windUnit = 'mph'
    await nextTick()
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toEqual({
      temperatureUnit: 'f',
      windUnit: 'mph',
      theme: 'system'
    })
  })

  it('toggles to the opposite of what is shown and keeps that choice', () => {
    const change = prefersDark(true)
    const settings = useSettingsStore()
    expect(settings.isDark).toBe(true)
    settings.toggleTheme()
    expect(settings.theme).toBe('light')
    expect(settings.isDark).toBe(false)
    change(false)
    settings.toggleTheme()
    expect(settings.theme).toBe('dark')
  })

  it('reads the system preference only after hydration, like the prerendered page', async () => {
    prefersDark(true)
    const nuxtApp = useNuxtApp()
    nuxtApp.isHydrating = true
    try {
      const settings = useSettingsStore()
      expect(settings.isDark).toBe(false)
      await nuxtApp.callHook('app:suspense:resolve')
      expect(settings.isDark).toBe(true)
    } finally {
      nuxtApp.isHydrating = false
    }
  })

  it('follows a change of the system theme while set to system', () => {
    const change = prefersDark(false)
    const settings = useSettingsStore()
    change(true)
    expect(settings.isDark).toBe(true)
  })
})
