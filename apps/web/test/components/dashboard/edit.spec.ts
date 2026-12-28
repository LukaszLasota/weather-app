import { mockComponent, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { DashboardTile } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { clearSharedForecasts } from '~/composables/useForecast'
import { LAST_PLACE_KEY, PLACES_KEY } from '~/stores/places'
import { apiError } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'
import { placeFixture, tileFixture } from '../../dashboard-fixture'
import { KRAKOW, OSLO, answerTiles, keep, kept, open, store } from '../../dashboard-page'
import { KRAKOW_COUNTY, warningsFixture } from '../../warnings-fixture'

// What a tile shows is in tiles.spec.ts; here only how the layout is changed.
mockComponent('TileState', { template: '<div><slot /></div>' })

registerEndpoint('/api/account', () => apiError(401, 'not_signed_in'))
answerTiles()
registerEndpoint('/api/warnings', () => warningsFixture([], { now: Date.now() }))
registerEndpoint('/api/counties', () => ({ counties: [KRAKOW_COUNTY] }))
const FOUND = [
  { id: 3091300, name: 'Mielec', latitude: 50.3, longitude: 21.4, country: 'Poland' },
  { id: 3143244, name: 'Oslo', latitude: 59.91, longitude: 10.75, country: 'Norway' }
]
registerEndpoint('/api/places/search', (event: { path: string }) => {
  const text = new URL(event.path, 'http://x').searchParams.get('q')!.toLowerCase()
  const more = { admin1: null, admin2: null, countryCode: null, timezone: null, population: null }
  return {
    results: FOUND.filter(({ name }) => name.toLowerCase().startsWith(text)).map((place) => ({
      ...place,
      ...more
    }))
  }
})

const of = (
  kind: DashboardTile['kind'],
  size: DashboardTile['size'] = 'small',
  place = KRAKOW
) => ({
  ...tileFixture(kind, place.id, size),
  place
})
const THREE = [of('now'), of('hours', 'wide'), of('air')]

let page: Awaited<ReturnType<typeof open>>
beforeEach(clearSharedForecasts)
afterEach(async () => {
  page.wrapper.unmount()
  // The window's own clean-up comes after it has gone.
  await new Promise((resolve) => setTimeout(resolve))
  document.body.innerHTML = ''
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
})

const focused = () => {
  const { activeElement: at } = document
  return at?.getAttribute('aria-label') ?? at?.textContent?.replace(/\s+/g, ' ').trim()
}
const focusOn = (name: string) => vi.waitFor(() => expect(focused()).toBe(name))
/** A button anywhere, the window too, by its name. */
const button = (name: string) => {
  const found = [...document.querySelectorAll<HTMLElement>('button')].filter(
    (one) =>
      (one.getAttribute('aria-label') ?? one.textContent!.replace(/^\s*\+/, '').trim()) === name
  )
  if (!found[0]) throw new Error(`No button "${name}"`)
  return found[0]
}
async function press(name: string) {
  const one = button(name)
  one.focus()
  one.click()
  await nextTick()
  await nextTick()
}
const layout = () =>
  (kept() as { tiles: DashboardTile[] }).tiles.map(
    ({ kind, size, place }) => `${kind} ${size} ${place.names.en ?? place.names.pl}`
  )
const said = () => page.main.get('[role="status"]').text()
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const alert = () => dialog()!.querySelector('[role="alert"]')?.textContent?.trim()
const radio = (name: string) =>
  [...dialog()!.querySelectorAll('label')]
    .find((label) => label.textContent!.trim().startsWith(name))!
    .querySelector('input')!
async function choose(name: string) {
  radio(name).click()
  await nextTick()
}

const search = () => dialog()!.querySelector<HTMLInputElement>('input[type="search"]')!
function type(text: string) {
  search().focus()
  search().value = text
  search().dispatchEvent(new Event('input', { bubbles: true }))
}
const listed = () =>
  vi.waitFor(() => expect(document.querySelector('[role="option"]')).not.toBeNull())
/** Presses a key in the search; true when the browser does with it what it does by itself. */
const key = (name: string) =>
  search().dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  )

async function edit(tiles: DashboardTile[] = THREE) {
  keep(tiles)
  page = await open()
  await press('Change the layout')
}

describe('changing the layout', () => {
  it('goes in and out with the focus on the button that leads back', async () => {
    await edit()
    await focusOn('Done')
    expect(page.text()).toContain('Every change is saved at once.')
    await expectNoAxeViolations(document.body)
    await press('Done')
    await focusOn('Change the layout')
    expect(page.main.find('[data-tool]').exists()).toBe(false)
  })

  it('moves a tile by its arrows, which keep the focus, and says where it is', async () => {
    await edit()
    await press('Move later: Now, Kraków')
    await focusOn('Move later: Now, Kraków')
    expect(said()).toBe('Now, Kraków: place 2 of 3')
    await press('Move later: Now, Kraków')
    expect(layout().map((tile) => tile.split(' ')[0])).toEqual(['hours', 'air', 'now'])
    // At the end the arrow does nothing, but does not lose the focus either.
    await focusOn('Move later: Now, Kraków')
    expect(button('Move later: Now, Kraków').getAttribute('aria-disabled')).toBe('true')
    await press('Move later: Now, Kraków')
    expect(said()).toBe('Now, Kraków: place 3 of 3')
    await press('Move earlier: Now, Kraków')
    await focusOn('Move earlier: Now, Kraków')
    expect(layout().map((tile) => tile.split(' ')[0])).toEqual(['hours', 'now', 'air'])
  })

  it('makes a tile wide and small again on the same button', async () => {
    await edit()
    await press('Make wider: Air, Kraków')
    expect(layout()[2]).toBe('air wide Kraków')
    expect(said()).toBe('Air, Kraków: a wide tile')
    await focusOn('Make smaller: Air, Kraków')
    await press('Make smaller: Air, Kraków')
    expect(layout()[2]).toBe('air small Kraków')
  })
})

describe('a removed tile', () => {
  it('can be put back where it was', async () => {
    await edit()
    await press('Remove: 48 hours, Kraków')
    expect(layout()).toHaveLength(2)
    expect(page.text()).toContain('The tile “48 hours, Kraków” has been removed.')
    await focusOn('Undo')
    await expectNoAxeViolations(document.body)
    await press('Undo')
    expect(layout()[1]).toBe('hours wide Kraków')
    await focusOn('Remove: 48 hours, Kraków')
    expect(page.text()).not.toContain('has been removed')
  })

  it.each([
    ['another change', () => press('Move later: Now, Kraków')],
    ['"Done"', () => press('Done')],
    ['a change from elsewhere', () => keep([of('river')])],
    ['the same tiles from elsewhere in another size', () => keep([of('now', 'wide'), of('air')])]
  ])('stays removed after %s', async (_, change) => {
    await edit()
    await press('Remove: 48 hours, Kraków')
    await focusOn('Undo')
    await change()
    await nextTick()
    expect(page.text()).not.toContain('has been removed')
  })

  it('leaves the way back when it was the last one', async () => {
    await edit([of('air')])
    await press('Remove: Air, Kraków')
    await focusOn('Undo')
    expect(page.text()).toContain('0 of 12 tiles')
    expect(page.text()).not.toContain('Make a dashboard of your own')
    await press('Undo')
    expect(layout()).toEqual(['air small Kraków'])
    await press('Remove: Air, Kraków')
    await press('Done')
    expect(page.text()).toContain('Make a dashboard of your own')
    await vi.waitFor(() => expect(document.activeElement).toBe(page.main.get('h1').element))
  })
})

describe('the window with a tile', () => {
  it('adds a tile and puts the focus on it', async () => {
    store(PLACES_KEY, [KRAKOW, OSLO])
    keep(THREE)
    page = await open()
    await press('Add a tile')
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Add a tile')
    await expectNoAxeViolations(dialog()!)
    await choose('Climate')
    await choose('Wide')
    await press('Add')
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(layout()[3]).toBe('climate wide Kraków')
    await focusOn('Climate since 1940Kraków →')
  })

  it('says of the buttons that open the window that they do', async () => {
    await edit([THREE[0]!])
    const opens = [...document.querySelectorAll('main button[aria-haspopup="dialog"]')]
    expect(opens.map((one) => one.getAttribute('aria-label') ?? one.textContent!.trim())).toEqual([
      '+Add a tile',
      'Change the data or the place: Now, Kraków',
      '+ Add a tile'
    ])
  })

  it.each(['Cancel', 'Close', 'Escape'])(
    '%s changes nothing and gives the focus back',
    async (way) => {
      keep(THREE)
      page = await open()
      await press('Add a tile')
      if (way === 'Escape')
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        )
      else await press(way)
      await vi.waitFor(() => expect(dialog()).toBeNull())
      await focusOn('+Add a tile')
      expect(layout()).toHaveLength(3)
    }
  )

  it('offers no place there is nothing about, and takes one that fits', async () => {
    store(PLACES_KEY, [OSLO, KRAKOW])
    keep([of('now')])
    page = await open()
    await press('Add a tile')
    expect(radio('Oslo').checked).toBe(true)
    await choose('Warnings')
    expect(radio('Oslo').disabled).toBe(true)
    expect(radio('Kraków').checked).toBe(true)
    expect(dialog()!.textContent).toContain("IMGW's warnings are only for places in Poland.")
    await choose('Air')
    expect(radio('Oslo').disabled).toBe(false)
  })

  it('finds another place by its name; Escape shuts the list first', async () => {
    keep([of('now')])
    page = await open()
    await press('Add a tile')
    // Nothing saved: no place to pick until one is found.
    await press('Add')
    await vi.waitFor(() => expect(alert()).toBe('Pick a place.'))
    type('mie')
    await listed()
    key('Escape')
    await vi.waitFor(() => expect(document.querySelector('[role="option"]')).toBeNull())
    expect(dialog()).not.toBeNull()
    type('miel')
    await listed()
    key('ArrowDown')
    await nextTick()
    key('Enter')
    await vi.waitFor(() => expect(document.activeElement).toBe(radio('Mielec')))
    expect(radio('Mielec').checked).toBe(true)
    expect(search().value).toBe('')
    expect(alert()).toBeUndefined()
    await press('Add')
    await vi.waitFor(() => expect(layout()).toEqual(['now small Kraków', 'now small Mielec']))
  })

  it('takes Enter in the search for no answer to the whole window', async () => {
    store(PLACES_KEY, [KRAKOW])
    keep([of('air')])
    page = await open()
    await press('Add a tile')
    type('os')
    // With no list to pick from the browser would send the form, for Kraków.
    expect(key('Enter')).toBe(false)
    expect(key('a')).toBe(true)
  })

  it('says when there is nothing about the place found, also the second time', async () => {
    store(PLACES_KEY, [KRAKOW])
    keep([of('now')])
    page = await open()
    await press('Add a tile')
    await choose('Warnings')
    const said = new Set()
    for (let time = 1; time <= 2; time++) {
      type('oslo')
      await listed()
      key('ArrowDown')
      await nextTick()
      key('Enter')
      await vi.waitFor(() => {
        expect(alert()).toBe(
          'There is no “Warnings” for Oslo. Pick another place, or something else to show.'
        )
        // Another element, so that a screen reader says it again.
        said.add(dialog()!.querySelector('[role="alert"]'))
        expect(said.size).toBe(time)
      })
      expect(document.activeElement).toBe(search())
      expect(radio('Oslo').disabled).toBe(true)
    }
    await expectNoAxeViolations(dialog()!)
    await choose('Air')
    expect(alert()).toBeUndefined()
    expect(radio('Oslo').checked).toBe(true)
  })

  it('has a list of cities for the climate since 1940', async () => {
    store(PLACES_KEY, [OSLO])
    keep([of('now')])
    page = await open()
    await press('Add a tile')
    await choose('Climate')
    const list = dialog()!.querySelector('select')!
    expect(list.selectedOptions[0]!.textContent).toBe('Pick a city')
    expect(dialog()!.querySelector('input[type="search"]')).toBeNull()
    list.value = '3099434'
    list.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    await expectNoAxeViolations(dialog()!)
    // It stays picked for another kind, now among the places offered.
    await choose('Air')
    expect(radio('Gdansk').checked).toBe(true)
    await choose('Climate')
    await press('Add')
    await vi.waitFor(() => expect(layout()[1]).toBe('climate small Gdansk'))
  })

  it('says when the tile is there already, also the second time, and when there is no room', async () => {
    store(PLACES_KEY, [KRAKOW])
    keep([
      ...THREE,
      ...Array.from({ length: 8 }, (_, i) => of('now', 'small', placeFixture(i + 1)))
    ])
    page = await open()
    await press('Add a tile')
    await press('Add')
    const there = 'This tile is on the dashboard already: Now, Kraków.'
    await vi.waitFor(() => expect(alert()).toBe(there))
    const before = dialog()!.querySelector('[role="alert"]')
    await press('Add')
    await vi.waitFor(() => expect(alert()).toBe(there))
    expect(dialog()!.querySelector('[role="alert"]')).not.toBe(before)
    await choose('River')
    expect(alert()).toBeUndefined()
    await press('Add')
    await vi.waitFor(() => expect(layout()).toHaveLength(12))
    // The thirteenth: said at once.
    await vi.waitFor(() => expect(dialog()).toBeNull())
    await press('Add a tile')
    expect(alert()).toContain('You have 12 tiles already')
    await choose('Against')
    expect(alert()).toBeUndefined()
    await press('Add')
    await vi.waitFor(() => expect(alert()).toContain('You have 12 tiles already'))
    expect(layout()).toHaveLength(12)
  })

  it('changes a tile where it is', async () => {
    store(PLACES_KEY, [KRAKOW, OSLO])
    await edit()
    await press('Change the data or the place: 48 hours, Kraków')
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Change the tile')
    expect(radio('48 hours').checked).toBe(true)
    expect(radio('Wide').checked).toBe(true)
    await choose('Oslo')
    await choose('A few days')
    await press('Save')
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(layout()).toEqual(['now small Kraków', 'days wide Oslo', 'air small Kraków'])
    await focusOn('Change the data or the place: A few days, Oslo')
  })

  it('says when the tile it changes has gone meanwhile', async () => {
    await edit()
    await press('Change the data or the place: 48 hours, Kraków')
    keep([of('now')])
    await nextTick()
    await press('Save')
    await vi.waitFor(() => expect(alert()).toContain('no longer on the dashboard'))
    await press('Cancel')
    await vi.waitFor(() => expect(document.activeElement).toBe(page.main.get('h1').element))
  })

  it('makes the first tile from the start card, for the place viewed last', async () => {
    store(LAST_PLACE_KEY, { ...OSLO, slug: '3143244-oslo' })
    page = await open()
    await press('Add the first tile')
    expect(radio('Oslo').checked).toBe(true)
    await press('Add')
    await vi.waitFor(() => expect(layout()).toEqual(['now small Oslo']))
    await focusOn('NowOslo →')
  })

  it('says nothing of the place of a tile that went away just before', async () => {
    await edit()
    const later = button('Move later: Now, Kraków')
    keep([of('hours'), of('air')])
    later.click()
    await nextTick()
    expect(said()).toBe('')
    expect(layout()).toHaveLength(2)
  })

  it('goes away with the dashboard of someone who signs out elsewhere', async () => {
    await edit()
    await press('Add a tile')
    store('weatherhub:dashboard:v1', null)
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(page.text()).toContain('Make a dashboard of your own')
    keep(THREE)
    await nextTick()
    expect(page.main.find('[data-tool]').exists()).toBe(false)
  })
})
