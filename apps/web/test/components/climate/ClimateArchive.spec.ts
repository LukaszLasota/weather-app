import type { ClimateArchive as Archive } from '@weatherhub/shared'
import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import ClimateArchive from '~/components/climate/ClimateArchive.vue'
import { useSettingsStore } from '~/stores/settings'
import { archiveFixture } from '../../climate-archive-fixture'
import { expectNoAxeViolations } from '../../axe'

// ECharts needs a canvas, which happy-dom does not have.
mockComponent('ClimateYearsChart', {
  props: ['points', 'description'],
  template: '<div data-years :data-count="points.length" :data-description="description" />'
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
let answer: () => Response
const gives = (archive: Archive) => (answer = () => json(archive))
beforeEach(() => {
  gives(archiveFixture())
  registerEndpoint('/api/climate/archive/3094802', () => answer())
})
afterEach(async () => {
  document.body.innerHTML = ''
  useSettingsStore().temperatureUnit = 'c'
  await useNuxtApp().$i18n.setLocale('en')
})

const open = () =>
  mountSuspended(ClimateArchive, { props: { id: 3094802 }, attachTo: document.body })
const text = (wrapper: { text(): string }) => wrapper.text().replaceAll('\u00a0', ' ')

describe('ClimateArchive', () => {
  it('says how much warmer the last years are, and shows every year as a table', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-years]').exists()).toBe(true))
    expect(text(wrapper)).toContain('Średnia temperatura rok po roku, 1940–2025')
    // 9.42 against 8.07.
    expect(text(wrapper)).toMatch(
      /Lata 2016–2025 były średnio o 1,4 °C cieplejsze niż lata 1961–1990\. Trend od 1940 roku: \+0,27 °C na dekadę\./
    )
    expect(text(wrapper)).toContain('Lata 40. i 50. opierają się na mniejszej liczbie pomiarów')
    expect(wrapper.get('[data-years]').attributes('data-count')).toBe('86')
    const compare = wrapper.findAll('a').find((a) => a.text() === 'Porównaj z innym miastem')
    expect(compare?.attributes('href')).toBe('/pl/climate/compare?a=3094802')
    expect(
      wrapper.get('[data-years]').attributes('data-description')!.replaceAll('\u00a0', ' ')
    ).toContain('Najcieplejszy rok: 2024 (11,2 °C), najchłodniejszy: 1940 (5,6 °C)')

    const toggle = wrapper.get('button[aria-expanded]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(86)
    expect(rows[0]!.findAll('th, td').map(text)).toEqual([
      '2025',
      '9,4 °C',
      '31,4 °C',
      '-17,2 °C',
      '612,3 mm'
    ])
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it.each([
    [
      'pl',
      'c',
      7.07,
      -0.31,
      'o 1 °C chłodniejsze niż lata 1961–1990. Trend od 1940 roku: -0,31 °C'
    ],
    ['pl', 'c', 8.11, 0, 'średnio tak samo ciepłe jak lata 1961–1990. Trend od 1940 roku: 0 °C'],
    ['en', 'f', 7.02, -0.3, 'on average 1.9 °F cooler than 1961–1990. Trend since 1940: -0.54 °F'],
    ['en', 'f', 9.42, 0.274, 'on average 2.4 °F warmer than 1961–1990. Trend since 1940: +0.49 °F']
  ] as const)('says any change in words: %s in %s', async (locale, unit, mean, perDecade, says) => {
    await useNuxtApp().$i18n.setLocale(locale)
    useSettingsStore().temperatureUnit = unit
    const { trend } = archiveFixture()
    gives(archiveFixture({ trend: { ...trend, perDecade, recent: { ...trend.recent, mean } } }))
    const wrapper = await open()
    await vi.waitFor(() => expect(text(wrapper)).toContain(says))
    wrapper.unmount()
  })

  it('has the records, each with its day or year, in the units chosen', async () => {
    useSettingsStore().temperatureUnit = 'f'
    const wrapper = await open()
    await vi.waitFor(() => expect(wrapper.find('dl').exists()).toBe(true))
    expect(wrapper.findAll('dl > div').map(text)).toEqual([
      'Highest temperature99 °F8 August 2015',
      'Lowest temperature-19.1 °F14 January 1987',
      'Most precipitation in a day81.4 mm8 July 1997',
      'Warmest year (mean)52.2 °F2024',
      'Coolest year (mean)42.1 °F1940'
    ])
    wrapper.unmount()
  })

  it('says how far the download is, without a chart', async () => {
    gives({ status: 'pending', years: 25, of: 86 })
    const wrapper = await open()
    await vi.waitFor(() => expect(text(wrapper)).toContain('25 of 86 years are here'))
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    expect(wrapper.find('[data-years]').exists()).toBe(false)
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it('says when it could not be had, and tries again', async () => {
    answer = () => json({ statusCode: 503, error: 'source_unavailable', message: '' }, 503)
    const wrapper = await open()
    await vi.waitFor(() =>
      expect(text(wrapper)).toContain('The climate archive could not be loaded')
    )
    gives(archiveFixture())
    await wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-years]').exists()).toBe(true))
    wrapper.unmount()
  })
})
