import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Place } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlaceSearch from '~/components/search/PlaceSearch.vue'
import { expectNoAxeViolations } from '../axe'

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))
mockNuxtImport('navigateTo', () => navigate)

const place = (id: number, name: string, admin1: string, country: string): Place => ({
  id,
  name,
  latitude: 50,
  longitude: 20,
  country,
  countryCode: null,
  admin1,
  admin2: null,
  timezone: null,
  population: null
})

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })

let answer: () => Response | Promise<Response>

beforeEach(() => {
  answer = () =>
    json({
      results: [
        place(3094802, 'Kraków', 'Małopolskie', 'Polska'),
        place(767605, 'Kraśnik', 'Lubelskie', 'Polska')
      ]
    })
  registerEndpoint('/api/places/search', () => answer())
  navigate.mockReset()
})

let mounted: { unmount: () => void } | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

async function typeInto(text: string, props: { target?: 'forecast' | 'climate' | 'planner' } = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const wrapper = await mountSuspended(PlaceSearch, { attachTo: host, props })
  mounted = wrapper
  const input = wrapper.get('input')
  await input.setValue(text)
  return { wrapper, input }
}

const status = () => document.querySelector('[role="status"]')!.textContent!.trim()
const options = () => [...document.querySelectorAll('[role="option"]')]

describe('PlaceSearch', () => {
  it('is a labelled combobox', async () => {
    const { input } = await typeInto('')
    expect(input.attributes('role')).toBe('combobox')
    const label = document.querySelector(`label[for="${input.attributes('id')}"]`)
    expect(label?.textContent).toBe('Search for a place')
  })

  it('lists suggestions with region and country, and announces the count', async () => {
    await typeInto('kra')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    expect(options()[0]!.textContent).toContain('Kraków')
    expect(options()[0]!.textContent).toContain('Małopolskie, Polska')
    expect(status()).toBe('2 results')
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('opens the place on ArrowDown and Enter', async () => {
    const { input } = await typeInto('kra')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/en/place/767605-krasnik'))
  })

  it('opens the place on click', async () => {
    await typeInto('kra')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    ;(options()[0] as HTMLElement).click()
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/en/place/3094802-krakow'))
  })

  it.each(['climate', 'planner'] as const)(
    "opens the place's %s when that is the target",
    async (target) => {
      await typeInto('kra', { target })
      await vi.waitFor(() => expect(options()).toHaveLength(2))
      ;(options()[0] as HTMLElement).click()
      await vi.waitFor(() =>
        expect(navigate).toHaveBeenCalledWith(`/en/place/3094802-krakow/${target}`)
      )
    }
  )

  it('closes the list on Escape and keeps the text', async () => {
    const { input } = await typeInto('kra')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input.element.dispatchEvent(escape)
    // Prevented: a search field would otherwise clear itself.
    expect(escape.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(options()).toHaveLength(0))
    expect(input.attributes('aria-expanded')).toBe('false')
    expect((input.element as HTMLInputElement).value).toBe('kra')
  })

  it('says when nothing was found, and Enter then does nothing', async () => {
    answer = () => json({ results: [] })
    const { input } = await typeInto('xyzzz')
    await vi.waitFor(() => expect(status()).toContain('No results for “xyzzz”'))
    await input.trigger('keydown', { key: 'Enter' })
    expect(navigate).not.toHaveBeenCalled()
    expect(options()).toHaveLength(0)
  })

  it('closes the old list as soon as the text changes', async () => {
    const { input } = await typeInto('kra')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    // The newer query never answers, so the check does not race the debounce.
    answer = () => new Promise<Response>(() => {})
    await input.setValue('krakz')
    await vi.waitFor(() => expect(input.attributes('aria-expanded')).toBe('false'))
    await input.trigger('keydown', { key: 'Enter' })
    // ArrowDown would let Reka reopen the list: still nothing for the old text.
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('keydown', { key: 'Enter' })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('caps the text at the API limit of 100 characters', async () => {
    const { input } = await typeInto('')
    expect(input.attributes('maxlength')).toBe('100')
  })

  it.each([
    ['3540', 'Too many searches at once. Try again in 59 min.'],
    ['86400', 'Too many searches at once. Try again in 24 h.'],
    ['', 'Too many searches at once. Try again in a moment.']
  ])('words a Retry-After of %j', async (retryAfter, text) => {
    answer = () =>
      json(
        { statusCode: 429, error: 'Too Many Requests', message: 'x' },
        429,
        retryAfter ? { 'retry-after': retryAfter } : {}
      )
    await typeInto('lizb')
    await vi.waitFor(() => expect(status()).toBe(text))
  })

  it('shows the wait from Retry-After on a 429', async () => {
    answer = () =>
      json({ statusCode: 429, error: 'Too Many Requests', message: 'x' }, 429, {
        'retry-after': '30'
      })
    await typeInto('lizb')
    await vi.waitFor(() => expect(status()).toBe('Too many searches at once. Try again in 30 s.'))
    await expectNoAxeViolations(document.body, { isolated: true })
  })
})
