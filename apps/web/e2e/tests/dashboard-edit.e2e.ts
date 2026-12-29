import { type Locator, type Page, expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import {
  ALL,
  KRAKOW,
  MIELEC,
  type Tile,
  keepPlaces,
  keepTiles,
  keptKinds,
  settled,
  sideways,
  tile,
  tiles
} from './dashboard-page'
import { expectSaved, signIn, somebody } from './sign-in'

const THREE: Tile[] = [
  ['now', 'small', KRAKOW],
  ['normal', 'small', KRAKOW],
  ['air', 'small', MIELEC]
]
const edit = (page: Page) => page.getByRole('button', { name: 'Zmień układ' }).click()
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const announced = (page: Page) =>
  page.locator('main > div > p[role="status"], main p.sr-only[role="status"]').first()

async function open(page: Page, layout: Tile[] = THREE) {
  await keepTiles(page, layout)
  await page.goto('/pl/dashboard/')
  await settled(page)
}

/** Only with Tab, as someone without a mouse gets there. */
async function tabTo(page: Page, target: Locator, back = false) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
  }
  throw new Error('Not reached with Tab')
}

test('a dashboard is made and arranged with the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a keyboard')
  await keepPlaces(page, [KRAKOW])
  await page.goto('/pl/dashboard/')
  await tabTo(page, button(page, 'Dodaj pierwszy kafelek'))
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Dodaj kafelek' })
  await tabTo(page, dialog.getByRole('radio', { name: /^Teraz/ }))
  await page.keyboard.press('ArrowDown')
  await expect(dialog.getByRole('radio', { name: /^48 godzin/ })).toBeChecked()
  await tabTo(page, dialog.getByRole('button', { name: 'Dodaj', exact: true }))
  await page.keyboard.press('Enter')
  await expect(tile(page, /^48 godzin/).getByRole('link')).toBeFocused()

  // The next one for a place found by its name.
  await tabTo(page, button(page, 'Dodaj kafelek'), true)
  await page.keyboard.press('Enter')
  await tabTo(page, dialog.getByLabel('Inne miejsce'))
  await page.keyboard.type('Krak')
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await page.keyboard.type('ó')
  await expect(page.getByRole('option').first()).toBeVisible()
  // The first one is picked out already.
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('radio', { name: 'Kraków' })).toBeFocused()
  await tabTo(page, dialog.getByRole('button', { name: 'Dodaj', exact: true }))
  await page.keyboard.press('Enter')
  await expect(tile(page, /^Teraz/).getByRole('link')).toBeFocused()
  expect(await keptKinds(page)).toBe('hours now')

  await tabTo(page, button(page, 'Zmień układ'), true)
  await page.keyboard.press('Enter')
  await expect(button(page, 'Gotowe')).toBeFocused()
  const earlier = button(page, 'Przesuń wcześniej: Teraz, Kraków')
  await tabTo(page, earlier)
  await page.keyboard.press('Enter')
  await expect(earlier).toBeFocused()
  await expect(earlier).toHaveAttribute('aria-disabled', 'true')
  await expect(announced(page)).toHaveText('Teraz, Kraków: miejsce 1 z 2')
  expect(await keptKinds(page)).toBe('now hours')
  await tabTo(page, button(page, 'Usuń: 48 godzin, Kraków'))
  await page.keyboard.press('Enter')
  await expect(button(page, 'Cofnij')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Usuń: 48 godzin, Kraków')).toBeFocused()
  await tabTo(page, button(page, 'Gotowe'), true)
  await page.keyboard.press('Enter')
  await expect(button(page, 'Zmień układ')).toBeFocused()
  await page.reload()
  await expect(tiles(page)).toHaveCount(2)
  expect(await keptKinds(page)).toBe('now hours')
})

test('a place is searched for in the window, with Enter too early and then with a click or a tap', async ({
  page,
  isMobile
}) => {
  await keepPlaces(page, [MIELEC])
  await open(page, [['air', 'small', MIELEC]])
  await button(page, 'Dodaj kafelek').click()
  const dialog = page.getByRole('dialog', { name: 'Dodaj kafelek' })
  await dialog.getByLabel('Inne miejsce').pressSequentially('Krak')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option').first()).toBeVisible()
  await expect(dialog).toBeVisible()
  expect(await keptKinds(page)).toBe('air')
  const option = page.getByRole('option', { name: /^Kraków/ }).first()
  await (isMobile ? option.tap() : option.click())
  await expect(dialog.getByRole('radio', { name: 'Kraków' })).toBeChecked()
  await button(page, 'Dodaj').click()
  await expect(dialog).toHaveCount(0)
  await expect(tile(page, /^Teraz/).getByRole('link')).toContainText('Kraków')
  expect(await keptKinds(page)).toBe('air now')
})

/** The middle of an element, on the screen. */
async function middle(of: Locator) {
  const box = (await of.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
/** A mouse, or a finger on a phone. */
async function pointer(page: Page, isMobile: boolean) {
  if (!isMobile)
    return {
      down: async ({ x, y }: { x: number; y: number }) => {
        await page.mouse.move(x, y)
        await page.mouse.down()
      },
      move: ({ x, y }: { x: number; y: number }) => page.mouse.move(x, y, { steps: 8 }),
      up: () => page.mouse.up()
    }
  const touch = await page.context().newCDPSession(page)
  let at = { x: 0, y: 0 }
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd') =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [at] })
  return {
    down: async (to: { x: number; y: number }) => {
      at = to
      await send('touchStart')
    },
    move: async (to: { x: number; y: number }) => {
      const from = at
      for (let i = 1; i <= 8; i++) {
        at = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }
        await send('touchMove')
      }
    },
    up: () => send('touchEnd')
  }
}
const handle = (of: Locator) => of.locator('[data-tool="grab"]')
/** The tiles as they are seen: by their places on the screen. */
const seen = (page: Page) =>
  tiles(page).evaluateAll((all) =>
    all
      .map((li) => ({
        kind: (li as HTMLElement).dataset.tile!.split(':')[0],
        box: li.getBoundingClientRect()
      }))
      .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
      .map(({ kind }) => kind)
      .join(' ')
  )

test('a tile is dragged by its handle, and kept once let go', async ({ page, isMobile }) => {
  await open(page)
  await edit(page)
  const by = await pointer(page, isMobile)
  const normal = tile(page, /^Na tle normy/)
  // Away from the edges of the screen, where the page would scroll under the tile.
  await normal.evaluate((one) => one.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await by.down(await middle(handle(tile(page, /^Teraz/))))
  await by.move(await middle(normal))
  await expect.poll(() => seen(page)).toBe('normal now air')
  expect(await keptKinds(page)).toBe('now normal air')
  await by.up()
  await expect.poll(() => keptKinds(page)).toBe('normal now air')
  await expect(announced(page)).toHaveText('Teraz, Kraków: miejsce 2 z 3')
  await page.reload()
  await expect(tiles(page).first()).toContainText('Na tle normy')
})

test('at the edge of the screen the page scrolls under the dragged tile', async ({
  page,
  isMobile
}) => {
  await open(page, ALL)
  await edit(page)
  const by = await pointer(page, isMobile)
  await handle(tile(page, /^Teraz/)).scrollIntoViewIfNeeded()
  await by.down(await middle(handle(tile(page, /^Teraz/))))
  const height = page.viewportSize()!.height
  const column = await middle(tile(page, /^Teraz/))
  await by.move({ x: column.x, y: height - 5 })
  await expect
    .poll(async () => (await seen(page)).split(' ').indexOf('now'), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(5)
  await by.move({ x: column.x, y: height / 2 })
  // Until the page has stopped, and the tiles with it.
  let shown = ''
  await expect(async () => {
    const before = shown
    shown = `${await page.evaluate(() => scrollY)} ${await seen(page)}`
    expect(shown).toBe(before)
  }).toPass({ intervals: [150] })
  await by.up()
  await expect.poll(async () => shown.endsWith(` ${await keptKinds(page)}`)).toBe(true)
})

test('Escape puts a dragged tile back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a keyboard')
  await open(page)
  await edit(page)
  await handle(tile(page, /^Teraz/)).scrollIntoViewIfNeeded()
  const by = await pointer(page, isMobile)
  await by.down(await middle(handle(tile(page, /^Teraz/))))
  await by.move(await middle(tile(page, /^Powietrze/)))
  await expect.poll(() => seen(page)).toBe('normal air now')
  await page.keyboard.press('Escape')
  await expect.poll(() => seen(page)).toBe('now normal air')
  await by.up()
  expect(await keptKinds(page)).toBe('now normal air')
})

test('a change in one tab shows in the other, and ends a drag there', async ({
  page,
  context,
  isMobile
}) => {
  test.skip(isMobile, 'two tabs side by side')
  await open(page)
  const other = await context.newPage()
  await other.goto('/pl/dashboard/')
  await edit(other)
  await edit(page)
  const by = await pointer(page, isMobile)
  await by.down(await middle(handle(tile(page, /^Teraz/))))
  await by.move(await middle(tile(page, /^Na tle normy/)))
  await expect.poll(() => seen(page)).toBe('normal now air')
  await button(other, 'Usuń: Powietrze, Mielec').click()
  await expect.poll(() => seen(page)).toBe('now normal')
  await by.up()
  expect(await keptKinds(page)).toBe('now normal')
  await button(other, 'Cofnij').click()
  await expect.poll(() => seen(page)).toBe('now normal air')
})

test('two devices of one account have one layout; signing out takes it away', async ({
  page,
  browser
}) => {
  const person = somebody('Ada Zielińska')
  await keepTiles(page, THREE)
  await signIn(page, person)
  await page.goto('/pl/dashboard/')
  await expect(page.getByText('3 z 12 kafelków · układ zapisany na Twoim koncie')).toBeVisible()

  // A device with a layout of its own gets the account's, and says so.
  const context = await browser.newContext()
  const other = await context.newPage()
  await keepTiles(other, [['river', 'small', KRAKOW]])
  await signIn(other, person)
  await expect(other.getByText('Na Twoim koncie jest już pulpit')).toBeVisible()
  await other.goto('/pl/dashboard/')
  await expect(tiles(other)).toHaveCount(3)
  await edit(other)
  await button(other, 'Przesuń wcześniej: Powietrze, Mielec').click()
  await button(other, 'Usuń: Na tle normy, Kraków').click()
  await expect.poll(() => keptKinds(other, 'shared')).toBe('now air')
  await expectSaved(other)

  await page.reload()
  await expect(tiles(page)).toHaveCount(2)
  await expect(tiles(page).nth(1)).toContainText('Powietrze')

  await page.goto('/pl/account')
  await page.getByRole('button', { name: 'Wyloguj', exact: true }).click()
  await expect.poll(() => keptKinds(page)).toBeNull()
  await page.goto('/pl/dashboard/')
  await expect(page.getByRole('heading', { name: 'Ułóż własny pulpit' })).toBeVisible()
  await context.close()
})

test('changing the layout fits in 320 px, and on a phone with text at 200%', async ({ page }) => {
  await keepPlaces(page, [KRAKOW, MIELEC])
  await page.setViewportSize({ width: 320, height: 800 })
  await open(page, ALL)
  await edit(page)
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0)
  await button(page, 'Dodaj kafelek').first().click()
  const dialog = page.getByRole('dialog')
  const inside = () => dialog.evaluate((box) => box.scrollWidth - box.clientWidth)
  await expect.poll(inside).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect.poll(inside).toBeLessThanOrEqual(0)
  await dialog.getByRole('button', { name: 'Anuluj' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0)
})

for (const scheme of ['light', 'dark'] as const)
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    test('changing the layout has no WCAG 2.1 AA violations', async ({ page }) => {
      await keepPlaces(page, [KRAKOW, { ...MIELEC, id: 1, latitude: 40 }])
      await open(page, ALL)
      await edit(page)
      await button(page, 'Usuń: Powietrze, Mielec').click()
      await expectNoAxeViolations(page)
      await button(page, 'Dodaj kafelek').first().click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('radio', { name: /^Rzeka/ }).check()
      await dialog.getByRole('button', { name: 'Dodaj', exact: true }).click()
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expectNoAxeViolations(page)
    })
  })
