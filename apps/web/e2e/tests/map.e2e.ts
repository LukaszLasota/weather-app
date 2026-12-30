import { noBackground } from './no-background'
import { expect, test } from './test'

test.beforeEach(({ page }) => noBackground(page))

const LANGUAGES = [
  { path: '/pl/map', title: 'Mapa pogody', city: 'Warszawa', fifth: /1,[56]/, last: '4,6 °C' },
  { path: '/en/map', title: 'Weather map', city: 'Warsaw', fifth: /1\.[56]/, last: '4.6 °C' }
]
for (const { path, title, city, fifth, last } of LANGUAGES)
  test(`${path} shows the cities at the hour of the slider and of the address`, async ({
    page
  }) => {
    await page.goto(`${path}?h=5`)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const slider = page.getByRole('slider')
    await expect(slider).toHaveValue('5')
    const table = page.getByRole('table')
    // The heading and the 21 cities.
    await expect(table.getByRole('row')).toHaveCount(22)
    const row = table.getByRole('row', { name: city })
    const marker = page.getByRole('button', { name: new RegExp(city) })
    await expect(marker).toBeVisible()
    // -1.5 °C; -1.6 °C when the hour has passed since the API's answer.
    await expect(row).toContainText(fifth)
    await expect(marker).not.toContainText('5°')

    // Every city has the recorded forecast, which ends with 4.6 °C.
    await slider.press('End')
    await expect(row).toContainText(last)
    await expect(marker).toContainText('5°')
    await expect(page).toHaveURL(/\?h=4[67]$/)
  })

test('no button of the map lies on a city', async ({ page }) => {
  await page.goto('/pl/map')
  const boxes = (all: Element[]) =>
    all
      .filter((one) => getComputedStyle(one).visibility === 'visible')
      .map((one) => one.getBoundingClientRect().toJSON() as DOMRect)
  const cities = page.locator('.maplibregl-marker button')
  await expect.poll(() => cities.evaluateAll(boxes).then((all) => all.length)).toBeGreaterThan(5)
  const buttons = page.getByRole('button', { name: /^(Przybliż|Oddal|Pokaż moją lokalizację)$/ })
  await expect(buttons).toHaveCount(3)
  const markers = await cities.evaluateAll(boxes)
  const covered = (await buttons.evaluateAll(boxes)).flatMap((button) =>
    markers.filter(
      (city) =>
        city.left < button.right &&
        city.right > button.left &&
        city.top < button.bottom &&
        city.bottom > button.top
    )
  )
  expect(covered).toEqual([])
})

test('without its code the page goes on, and says so', async ({ page }) => {
  let refused = 0
  await page.route('**/_nuxt/*.js', async (route) => {
    const response = await route.fetch()
    if (!(await response.text()).includes('maplibregl-canvas')) return route.fulfill({ response })
    refused++
    return route.abort()
  })
  await page.goto('/pl/map')
  await expect(
    page.getByRole('alert').filter({ hasText: 'Nie udało się wczytać mapy' })
  ).toBeVisible()
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(22)
  expect(refused).toBeGreaterThan(0)
})

test('Tab goes from the map to its markers, the biggest city first', async ({ page }) => {
  await page.goto('/pl/map')
  const warsaw = page.getByRole('button', { name: /Warszawa/ })
  await expect(warsaw).toBeVisible()
  await page.locator('.maplibregl-canvas').focus()
  await page.keyboard.press('Tab')
  await expect(warsaw).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /Kraków/ })).toBeFocused()
})

test('without WebGL 2 the page keeps the table and the slider', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/pl/map')
  await expect(page.getByRole('alert')).toContainText('potrzebny jest WebGL 2')
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(22)
  await expect(page.getByRole('slider')).toBeVisible()
})

test('a point from the address asks the API once, and opens its forecast', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/^\/api\/(forecast|places)/.test(pathname)) asked.push(pathname)
  })
  await page.goto('/pl/map?at=50.06,19.94')
  const link = page.getByRole('link', { name: 'Prognoza dla miejsca: Kraków' })
  await expect(link).toBeVisible()
  expect(asked.sort()).toEqual(['/api/forecast', '/api/places/nearest'])
  await link.click()
  await expect(page).toHaveURL(/\/pl\/place\/(@|%40)50\.06(,|%2C)19\.94\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Kraków' })).toBeVisible()
})

test('a click where a marker without room is hidden picks the point under it', async ({ page }) => {
  await page.goto('/pl/map')
  // On the map but hidden by a bigger city's marker.
  const hidden = page.locator('.maplibregl-marker:has(> button.invisible)')
  await expect(hidden.first()).toBeAttached()
  const spot = await hidden.evaluateAll((elements) => {
    const points = elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2, y: y + height - 4 }
    })
    // One in the view that no visible marker or control covers.
    return points.find(({ x, y }) => {
      const top = document.elementFromPoint(x, y)
      return top?.closest('.maplibregl-canvas-container') && !top.closest('button')
    })
  })
  expect(spot).toBeDefined()
  await page.mouse.click(spot!.x, spot!.y)
  await expect(page.getByRole('img', { name: 'Wybrane miejsce' })).toBeAttached()
  await expect(page).toHaveURL(/\?at=5\d(\.\d+)?,\d+(\.\d+)?$/)
})

test('a city on the map opens from the keyboard, and Escape goes back to it', async ({ page }) => {
  await page.goto('/pl/map')
  const krakow = page.getByRole('button', { name: /Kraków/ })
  await krakow.press('Enter')
  await expect(page.getByRole('heading', { level: 2, name: 'Kraków' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(krakow).toBeFocused()
  await expect(page).toHaveURL(/\/pl\/map\/?$/)
})
