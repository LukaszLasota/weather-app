import { type Page, expect } from '@playwright/test'

// The dashboard's page, for the tests of its tiles and of changing its layout.

const place = (
  id: number,
  name: string,
  latitude: number,
  longitude: number,
  country = 'Polska'
) => ({
  id,
  names: { pl: name, en: name },
  admin1: null,
  country,
  latitude,
  longitude
})
export const KRAKOW = place(3094802, 'Kraków', 50.06143, 19.93658)
export const MIELEC = place(3091300, 'Mielec', 50.28708, 21.42414)

export type Tile = [kind: string, size: 'small' | 'wide', place: typeof KRAKOW]
/** All nine kinds, in both sizes. */
export const ALL: Tile[] = [
  ['now', 'small', KRAKOW],
  ['normal', 'small', KRAKOW],
  ['hours', 'wide', KRAKOW],
  ['days', 'wide', KRAKOW],
  ['planner', 'small', KRAKOW],
  ['planner', 'wide', MIELEC],
  ['air', 'small', MIELEC],
  ['warnings', 'small', KRAKOW],
  ['river', 'wide', KRAKOW],
  ['climate', 'wide', KRAKOW]
]

/** This browser with something kept from before, unless the page has changed it since. */
export const keep = (page: Page, key: string, value: unknown) =>
  page.addInitScript(
    ([name, text]) => localStorage.getItem(name!) ?? localStorage.setItem(name!, text!),
    [key, JSON.stringify(value)]
  )
export const keepTiles = (page: Page, tiles: Tile[]) =>
  keep(page, 'weatherhub:dashboard:v1', {
    owner: null,
    tiles: tiles.map(([kind, size, of]) => ({ kind, size, place: of })),
    shared: null
  })
export const keepPlaces = (page: Page, places: (typeof KRAKOW)[]) =>
  keep(page, 'weatherhub:places:v1', places)

/** The kinds of the tiles kept, in their order; or of those the account is known to have. */
export const keptKinds = (page: Page, which: 'tiles' | 'shared' = 'tiles') =>
  page.evaluate((part) => {
    const kept = JSON.parse(localStorage.getItem('weatherhub:dashboard:v1') ?? 'null') as Record<
      string,
      { kind: string }[]
    > | null
    return kept?.[part]?.map(({ kind }) => kind).join(' ') ?? null
  }, which)

export const board = (page: Page) => page.getByRole('list', { name: 'Kafelki' })
export const tiles = (page: Page) => board(page).locator('> li[data-tile]')
export const tile = (page: Page, name: string | RegExp) =>
  tiles(page).filter({ has: page.getByRole('heading', { name }) })
export const settled = (page: Page) =>
  expect(page.locator('main [aria-busy="true"]:visible')).toHaveCount(0)

/** How far the page can be scrolled sideways, in px. */
export const sideways = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement
    return scrollWidth - clientWidth
  })
