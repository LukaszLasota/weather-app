// Takes the README screenshots of a running WeatherHub with Playwright: the
// light and the dark theme, on a desktop and a phone. Run from apps/web:
//   node scripts/screenshots.mjs https://<host>
// It writes docs/screenshots/*.png at the repository root.
import { chromium, devices } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const base = process.argv[2]?.replace(/\/$/, '')
if (!base?.startsWith('http')) {
  console.error('usage: node scripts/screenshots.mjs <base URL>')
  process.exit(1)
}
const out = fileURLToPath(new URL('../../../docs/screenshots/', import.meta.url))
mkdirSync(out, { recursive: true })

// Three saved places: the start page opens on the first, a place page shows it as saved.
const PLACES = [
  [3094802, 'Krakow', 'Kraków', 'Lesser Poland', 50.06143, 19.93658],
  [2643743, 'London', 'Londyn', 'England', 51.50853, -0.12574],
  [3117735, 'Madrid', 'Madryt', 'Madrid', 40.4165, -3.70256]
].map(([id, en, pl, admin1, latitude, longitude]) => ({
  id,
  names: { en, pl },
  admin1,
  country: null,
  latitude,
  longitude
}))

const SHOTS = [
  {
    name: 'desktop-light-place',
    device: 'desktop',
    theme: 'light',
    path: '/en/place/3094802-krakow'
  },
  {
    name: 'desktop-dark-climate',
    device: 'desktop',
    theme: 'dark',
    path: '/en/place/3094802-krakow/climate'
  },
  { name: 'phone-light-home', device: 'phone', theme: 'light', path: '/en/' },
  { name: 'phone-dark-place', device: 'phone', theme: 'dark', path: '/en/place/3094802-krakow' }
]

const DEVICES = {
  desktop: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 },
  phone: { ...devices['Pixel 7'] }
}

const browser = await chromium.launch()
// Closing the browser closes its contexts, also when a page fails.
try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      ...DEVICES[shot.device],
      locale: 'en-GB',
      timezoneId: 'Europe/Warsaw'
    })
    await context.addInitScript(
      ([theme, places]) => {
        localStorage.setItem(
          'weatherhub:settings:v1',
          JSON.stringify({ temperatureUnit: 'c', windUnit: 'kmh', theme })
        )
        localStorage.setItem('weatherhub:places:v1', JSON.stringify(places))
      },
      [shot.theme, PLACES]
    )
    const page = await context.newPage()
    const response = await page.goto(base + shot.path, { waitUntil: 'networkidle' })
    if (!response?.ok())
      throw new Error(`${shot.path}: HTTP ${response?.status() ?? 'no response'}`)
    // Charts animate in; fonts and data settle.
    await page.waitForTimeout(2000)
    await page.screenshot({ path: `${out}${shot.name}.png` })
    await context.close()
    console.log(`screenshots: ${shot.name}.png`)
  }
} finally {
  await browser.close()
}
