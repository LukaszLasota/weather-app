import type { AccountSettings } from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, shallowRef } from 'vue'
import { usePersisted } from '~/composables/usePersistedRef'
import { isTemperatureUnit, isWindUnit } from '~/utils/units'

/** The same in this browser and in an account. */
type Settings = AccountSettings
export type Theme = Settings['theme']

export const SETTINGS_KEY = 'weatherhub:settings:v1'
const DEFAULTS: Settings = { temperatureUnit: 'c', windUnit: 'kmh', theme: 'system' }
const THEMES: readonly Theme[] = ['light', 'dark', 'system']

export function isSettings(value: unknown): value is Settings {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    isTemperatureUnit(v.temperatureUnit) &&
    isWindUnit(v.windUnit) &&
    THEMES.includes(v.theme as Theme)
  )
}

/** Whether the system asks for a dark theme, kept up to date in the browser. */
function useSystemDark() {
  const dark = shallowRef(false)
  if (import.meta.client && typeof window.matchMedia === 'function') {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    // Like the stored settings, read after hydration: the prerendered page
    // was built without a system preference.
    const read = () => {
      dark.value = query.matches
    }
    const nuxtApp = tryUseNuxtApp()
    if (nuxtApp?.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', read)
    else read()
    const onChange = (event: { matches: boolean }) => (dark.value = event.matches)
    query.addEventListener('change', onChange)
    onScopeDispose(() => query.removeEventListener('change', onChange))
  }
  return dark
}

/** Units and theme, saved in the browser (weatherhub:settings:v1). */
export const useSettingsStore = defineStore('settings', () => {
  const { state: settings, reread } = usePersisted(SETTINGS_KEY, DEFAULTS, isSettings)
  const systemDark = useSystemDark()

  const field = <K extends keyof Settings>(name: K) =>
    computed<Settings[K]>({
      get: () => settings.value[name],
      set: (value) => {
        reread()
        settings.value = { ...settings.value, [name]: value }
      }
    })

  const temperatureUnit = field('temperatureUnit')
  const windUnit = field('windUnit')
  const theme = field('theme')
  const isDark = computed(
    () => theme.value === 'dark' || (theme.value === 'system' && systemDark.value)
  )

  /** Switches to the opposite of what is shown and keeps it, whatever the system says. */
  function toggleTheme() {
    theme.value = isDark.value ? 'light' : 'dark'
  }

  /** All of them at once, as an account has them. */
  const current = computed<Settings>({
    get: () => settings.value,
    set: (value) => (settings.value = value)
  })

  return { current, reread, temperatureUnit, windUnit, theme, isDark, toggleTheme }
})
