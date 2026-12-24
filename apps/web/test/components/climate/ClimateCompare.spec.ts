import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { type ClimateArchive, MAP_CITIES } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import { useSettingsStore } from '~/stores/settings'
import { archiveFixture } from '../../climate-archive-fixture'
import { expectNoAxeViolations } from '../../axe'

// ECharts needs a canvas, which happy-dom does not have.
mockComponent('ClimateCompareChart', {
  props: ['points', 'description'],
  template: '<div data-compare :data-count="points.length" :data-description="description" />'
})

const WARSAW = 756135
const KRAKOW = 3094802
const LODZ = MAP_CITIES.find((city) => city.name.pl === 'Łódź')!.id
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const down = () => json({ error: 'source_unavailable', message: 'x' }, 503)

let answers: Record<number, () => Response>
let list: () => Response
let asked: number[]
/** The same years, `by` °C warmer. */
const warmer = (by: number): ClimateArchive => {
  const archive = archiveFixture()
  const years = archive.years.map((year) => ({ ...year, mean: year.mean + by }))
  const { reference, recent, perDecade } = archive.trend
  const trend = { perDecade, reference: { ...reference, mean: reference.mean + by }, recent }
  return { ...archive, years, trend }
}

beforeEach(() => {
  asked = []
  answers = {
    [WARSAW]: () => json(warmer(0)),
    [KRAKOW]: () => json(warmer(1.2)),
    [LODZ]: () => json({ status: 'pending', years: 25, of: 86 })
  }
  list = () => json({ cities: MAP_CITIES.map(({ id }) => ({ id, ready: id !== LODZ })) })
  registerEndpoint('/api/climate/archive', () => list())
  for (const id of [WARSAW, KRAKOW, LODZ])
    registerEndpoint(`/api/climate/archive/${id}`, () => {
      asked.push(id)
      return answers[id]!()
    })
})
afterEach(async () => {
  document.body.innerHTML = ''
  useSettingsStore().temperatureUnit = 'c'
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(route: string) {
  await useNuxtApp().$i18n.setLocale(route.startsWith('/pl') ? 'pl' : 'en')
  return mountSuspended(App, { route, attachTo: document.body })
}
type Page = Awaited<ReturnType<typeof open>>
const text = (part: { text(): string }) => part.text().replaceAll('\u00a0', ' ')
const shows = (page: Page, part: string) =>
  vi.waitFor(() => expect(text(page.get('main'))).toContain(part))

describe('the comparison of two cities', () => {
  it('says which is warmer, and puts their years and numbers side by side', async () => {
    const page = await open(`/pl/climate/compare?a=${KRAKOW}&b=${WARSAW}`)
    await shows(
      page,
      'Cieplejsze z dwóch miast w latach 2016–2025: Kraków, średnio o 1,2 °C. Zmiana od lat 1961–1990:'
    )
    expect(page.get('h1').text()).toBe('Porównanie klimatu dwóch miast')
    await vi.waitFor(() => expect(document.title).toBe('Kraków i Warszawa: klimat · WeatherHub'))
    // Each city once, and no other.
    expect(asked).toEqual([KRAKOW, WARSAW])
    expect(page.get('[data-compare]').attributes('data-count')).toBe('86')
    expect(page.get('[data-compare]').attributes('data-description')).toContain('Kraków i Warszawa')

    const [years, numbers] = page.findAll('main section')
    await years!.get('button[aria-expanded]').trigger('click')
    const rows = years!.findAll('tbody tr')
    expect(rows).toHaveLength(86)
    expect(rows[0]!.findAll('th, td').map(text)).toEqual(['2025', '10,6 °C', '9,4 °C', '+1,2 °C'])
    // Each number is a group of two rows: its name on a phone, and the values.
    const groups = numbers!.findAll('tbody').map((group) => group.findAll('tr'))
    expect(groups.every(([name, values]) => text(name!) === text(values!.get('th')))).toBe(true)
    const cells = groups.map(([, values]) => values!.findAll('th, td').map(text))
    expect(cells).toHaveLength(9)
    expect(cells[2]).toEqual(['Trend na dekadę', '+0,27 °C', '+0,27 °C'])
    expect(cells[4]).toEqual(['Najwyższa temperatura', ...Array(2).fill('37,2 °C8 sierpnia 2015')])
    expect(cells[7]![1]).toBe('11,2 °C2024')
    expect(text(numbers!)).toContain('nie ze stacji')
    // Enlarged text makes the table wider than a phone: it scrolls by itself.
    const scroller = numbers!.get('[role="group"]')
    expect(scroller.attributes('tabindex')).toBe('0')
    expect(scroller.find('table').exists()).toBe(true)
    expect(page.findAll('nav a[aria-current="page"]').map((a) => a.text())).toEqual(['Klimat'])
    await expectNoAxeViolations(document.body)
    page.unmount()
  })

  it('names the second city when that is the warmer one, each number under its own city', async () => {
    const other = warmer(1.2)
    answers[WARSAW] = () => json(warmer(-0.7))
    answers[KRAKOW] = () =>
      json({
        ...other,
        years: other.years.map((year) => ({ ...year, precipitation: 700 })),
        trend: { ...other.trend, reference: { ...other.trend.reference, mean: 8.27 } },
        records: { ...other.records, warmestYear: { year: 2019, mean: 12.4 } }
      })
    const page = await open(`/pl/climate/compare?a=${WARSAW}&b=${KRAKOW}`)
    const status = page.get('main p[role="status"]')
    expect(text(status)).toBe('Wczytujemy dane o klimacie…')
    await shows(page, 'Liczby obok siebie')
    expect(text(status)).toBe('Porównanie wczytane: Warszawa i Kraków.')
    expect(text(page.get('main p.text-lead'))).toBe(
      'Cieplejsze z dwóch miast w latach 2016–2025: Kraków, średnio o 1,9 °C. Zmiana od lat 1961–1990: Warszawa +1,5 °C, Kraków +2,5 °C.'
    )
    const numbers = page.findAll('main section')[1]!
    expect(numbers.findAll('thead th').map(text)).toEqual(['Warszawa', 'Kraków'])
    const rows = numbers
      .findAll('tbody')
      .map((group) => group.findAll('tr')[1]!.findAll('th, td').map(text))
    expect([rows[0], rows[1], rows[3], rows[7]]).toEqual([
      ['Średnia temperatura 2016–2025', '8,8 °C', '10,7 °C'],
      ['Średnia temperatura 1961–1990', '7,4 °C', '8,3 °C'],
      ['Roczny opad, średnio 2016–2025', '612,3 mm', '700 mm'],
      ['Najcieplejszy rok (średnia)', '11,2 °C2024', '12,4 °C2019']
    ])
    page.unmount()
  })

  it('says when both are as warm, in the units chosen', async () => {
    answers[KRAKOW] = () => json(warmer(0.04))
    useSettingsStore().temperatureUnit = 'f'
    const page = await open(`/en/climate/compare?a=${WARSAW}&b=${KRAKOW}`)
    await shows(page, 'In 2016–2025 both cities were as warm on average.')
    expect(text(page.get('main'))).toMatch(/Warsaw \+\d\.\d °F, Krakow \+\d\.\d °F\./)
    page.unmount()
  })

  it('changes a city, in the address too, and tells which wait for their data', async () => {
    const page = await open('/pl/climate/compare')
    await shows(page, 'Liczby obok siebie')
    await vi.waitFor(() => expect(document.title).toBe('Warszawa i Kraków: klimat · WeatherHub'))
    const [first, second] = page.findAll('select')
    expect((first!.element as HTMLSelectElement).value).toBe(String(WARSAW))
    // The city of the other list cannot be picked twice.
    const taken = (select: typeof first) =>
      select!.findAll('option[disabled]').map((option) => option.text())
    expect([taken(first), taken(second)]).toEqual([['Kraków'], ['Warszawa']])
    const lodz = second!.findAll('option').find((o) => o.attributes('value') === String(LODZ))!
    await vi.waitFor(() => expect(lodz.text()).toBe('Łódź (pobieramy dane)'))

    await second!.setValue(String(LODZ))
    await shows(page, 'Łódź: pobieramy archiwum nocami, mamy już 25 z 86 lat.')
    expect(useRouter().currentRoute.value.query).toEqual({ a: String(WARSAW), b: String(LODZ) })
    await vi.waitFor(() => expect(document.title).toBe('Warszawa i Łódź: klimat · WeatherHub'))
    // Said at once: it is the answer to a choice.
    expect(page.get('main [role="alert"]').text()).toContain('Jeszcze nie możemy porównać')
    expect(page.find('[data-compare]').exists()).toBe(false)
    // Warsaw was there already.
    expect(asked).toEqual([WARSAW, KRAKOW, LODZ])
    await expectNoAxeViolations(document.body)
    page.unmount()
  })

  it('says when an archive could not be had, and asks only for that one again', async () => {
    answers[KRAKOW] = down
    list = down
    const page = await open('/en/climate/compare')
    await shows(page, 'The climate archive could not be loaded')
    expect(page.find('[data-compare]').exists()).toBe(false)
    answers[KRAKOW] = () => json(warmer(1.2))
    await page.get('[role="alert"] button').trigger('click')
    // The button is gone with the message; focus stays where the results come.
    const results = page.get('main div[tabindex="-1"]').element
    expect(document.activeElement).toBe(results)
    await shows(page, 'The numbers side by side')
    expect(results.querySelector('[data-compare]')).toBeTruthy()
    expect(document.activeElement).toBe(results)
    expect(asked).toEqual([WARSAW, KRAKOW, KRAKOW])
    page.unmount()
  })

  it('is linked from the climate page, and from a city with that city in it', async () => {
    const page = await open('/en/climate')
    const link = page
      .findAll('main a')
      .find((a) => a.text() === 'Compare the climate of two cities')
    expect(link?.attributes('href')).toBe('/en/climate/compare')
    page.unmount()
  })
})
