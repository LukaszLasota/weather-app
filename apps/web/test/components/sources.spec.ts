import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import AppFooter from '~/components/layout/AppFooter.vue'
import { expectNoAxeViolations } from '../axe'

const LICENCE = 'https://creativecommons.org/licenses/by/4.0/'

beforeEach(() => {
  localStorage.clear()
  // The start page asks nothing without saved places; any call is an error here.
  registerEndpoint('/api/forecast', () => new Response(null, { status: 500 }))
})

afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(locale: 'pl' | 'en', path: string) {
  await useNuxtApp().$i18n.setLocale(locale)
  return mountSuspended(App, { route: `/${locale}${path}`, attachTo: document.body })
}

describe('data sources page', () => {
  it.each([
    ['pl', 'Źródła danych'],
    ['en', 'Data sources']
  ] as const)('names Open-Meteo and links its licence (%s)', async (locale, title) => {
    const wrapper = await open(locale, '/sources')
    const main = wrapper.get('main')
    expect(main.get('h1').text()).toBe(title)
    expect(main.text()).toContain('Open-Meteo')
    expect(main.text()).toContain('GeoNames')
    expect(main.find('a[href="https://open-meteo.com/"]').exists()).toBe(true)
    expect(main.find('a[href="https://www.geonames.org/"]').exists()).toBe(true)
    const licence = main.findAll(`a[href="${LICENCE}"]`)
    expect(licence.length).toBeGreaterThan(0)
    expect(licence[0]!.text()).toContain('CC BY 4.0')
    // IMGW requires both sentences, in these words.
    expect(main.findAll('[lang="pl"]').map((e) => e.text())).toEqual(
      expect.arrayContaining([
        'Źródłem pochodzenia danych jest Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy.',
        'Dane Instytutu Meteorologii i Gospodarki Wodnej – Państwowego Instytutu Badawczego zostały przetworzone.'
      ])
    )
    expect(main.text()).toMatch(locale === 'pl' ? /w promieniu 20 km/ : /within 20 km/)
    expect(main.find('a[href="https://powietrze.gios.gov.pl/pjp/home"]').text()).toContain('GIOŚ')
    // Copernicus asks for this sentence.
    expect(main.text()).toContain(
      'Generated using Copernicus Atmosphere Monitoring Service information.'
    )
    // How fresh the data is: 15 minutes, an hour, 30 days.
    expect(main.text()).toMatch(/15 min/)
    expect(main.text()).toMatch(locale === 'pl' ? /co godzinę/ : /every hour/)
    expect(main.text()).toMatch(/30/)
    // The climate sources: ERA5 through Open-Meteo, and NASA POWER credited as it asks.
    expect(main.find('a[href="https://cds.climate.copernicus.eu/"]').exists()).toBe(true)
    expect(main.find('a[href="https://power.larc.nasa.gov/"]').exists()).toBe(true)
    expect(main.text()).toContain('NASA Langley Research Center (LaRC) POWER Project')
    // The main navigation links the page too (the router marks it current;
    // the test router does not, so that part is checked in the browser).
    expect(wrapper.get(`header nav a[href="/${locale}/sources"]`).text()).toBe(title)
    await vi.waitFor(() => expect(document.title).toBe(`${title} · WeatherHub`))
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('links the same page in the other language', async () => {
    const wrapper = await open('pl', '/sources')
    expect(wrapper.get('a[hreflang]').attributes('href')).toBe('/en/sources')
    wrapper.unmount()
  })
})

// The layout puts the footer on every page; mounted on its own here, because
// switching the app between two pages from one test to the next breaks the
// test renderer.
describe('footer', () => {
  it.each([
    ['pl', 'Źródła danych'],
    ['en', 'Data sources']
  ] as const)('links the sources and privacy pages in its language (%s)', async (locale, label) => {
    await useNuxtApp().$i18n.setLocale(locale)
    const wrapper = await mountSuspended(AppFooter, {
      route: `/${locale}`,
      attachTo: document.body
    })
    const link = wrapper.get(`a[href="/${locale}/sources"]`)
    expect(link.text()).toBe(label)
    expect(wrapper.get(`a[href="/${locale}/privacy"]`).text()).toBe(
      locale === 'pl' ? 'Prywatność' : 'Privacy'
    )
    expect(wrapper.text()).toContain('Open-Meteo')
    expect(wrapper.find('a[href="https://github.com/LukaszLasota/weather-app"]').exists()).toBe(
      true
    )
    await expectNoAxeViolations(wrapper.element, { isolated: true })
    wrapper.unmount()
  })
})
