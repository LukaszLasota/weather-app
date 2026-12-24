import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRuntimeConfig } from '#imports'
import App from '~/app.vue'
import { SETTINGS_KEY } from '~/stores/settings'
import { LAST_PLACE_KEY, PLACES_KEY } from '~/stores/places'
import { ACCOUNT_KEY } from '~/stores/account'
import { expectNoAxeViolations } from '../axe'

afterEach(async () => {
  useRuntimeConfig().public.accounts = true
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(locale: 'pl' | 'en') {
  await useNuxtApp().$i18n.setLocale(locale)
  return mountSuspended(App, { route: `/${locale}/privacy`, attachTo: document.body })
}

describe('privacy page', () => {
  it.each([
    ['pl', 'Prywatność', /localStorage/],
    ['en', 'Privacy', /localStorage/]
  ] as const)(
    'says what happens to data, and who to write to (%s)',
    async (locale, title, storage) => {
      const wrapper = await open(locale)
      const main = wrapper.get('main')
      expect(main.get('h1').text()).toBe(title)
      expect(main.get('a[href="mailto:lukaszlasota89r@gmail.com"]').text()).toBe(
        'lukaszlasota89r@gmail.com'
      )
      expect(main.text()).toMatch(storage)
      // The cookies, by their names, and the services the server asks.
      expect(main.findAll('code').map((name) => name.text())).toEqual([
        'i18n_redirected',
        '__Host-weatherhub.session_token',
        '__Host-weatherhub.oauth_state'
      ])
      expect(main.text()).toContain('Open-Meteo')
      expect(main.text()).toContain('NASA POWER')
      expect(main.text()).toContain('cyber_Folks')
      expect(main.text()).toMatch(/skrócie adresu|hash of the address/)
      expect(main.findAll('h2').length).toBe(6)
      await vi.waitFor(() => expect(document.title).toBe(`${title} · WeatherHub`))
      await expectNoAxeViolations(document.body)
      wrapper.unmount()
    }
  )

  it('says there are no accounts while the site has none', async () => {
    useRuntimeConfig().public.accounts = false
    const wrapper = await open('en')
    const main = wrapper.get('main')
    expect(main.text()).toContain('with no accounts, ads or analytics')
    expect(main.findAll('code').map((name) => name.text())).toEqual(['i18n_redirected'])
    expect(main.findAll('h2').length).toBe(5)
    wrapper.unmount()
  })

  it('names only the keys the app really stores', () => {
    // The page speaks of settings, "My places", the place viewed last and the account:
    // a new key in localStorage means a new sentence there.
    expect([SETTINGS_KEY, PLACES_KEY, LAST_PLACE_KEY, ACCOUNT_KEY]).toEqual([
      'weatherhub:settings:v1',
      'weatherhub:places:v1',
      'weatherhub:last-place:v2',
      'weatherhub:account:v1'
    ])
  })
})
