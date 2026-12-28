// Draws the app's icons (public/icons/*.png) from the logo of the header, in
// the colours of the dark theme. Run it by hand after a change of the logo:
//   node scripts/make-icons.mjs
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const OUT = fileURLToPath(new URL('../public/icons/', import.meta.url))
const [SURFACE, SUN, CLOUD] = ['#111a2e', '#fda766', '#8ab4ff']

/** `logo`: the share of the side that the logo takes; `corner`: of a rounded one. */
const ICONS = [
  { file: 'icon-48.png', size: 48, logo: 0.78, corner: 0.22 },
  { file: 'icon-192.png', size: 192, logo: 0.66, corner: 0.22 },
  { file: 'icon-512.png', size: 512, logo: 0.66, corner: 0.22 },
  // The system cuts these to its own shape: a full square, and for "maskable"
  // the logo within the circle of 80% that is always seen.
  { file: 'icon-maskable-512.png', size: 512, logo: 0.54, corner: 0 },
  { file: 'apple-touch-icon.png', size: 180, logo: 0.66, corner: 0 }
]

const svg = ({ size, logo, corner }) => {
  // The logo is drawn in 3–28 by 3–27 of its 32 units.
  const scale = (size * logo) / 25
  const [x, y] = [size / 2 - 15.5 * scale, size / 2 - 15 * scale]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" style="display:block">
    <rect width="${size}" height="${size}" rx="${size * corner}" fill="${SURFACE}"/>
    <g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke-width="2">
      <g stroke="${SUN}"><circle cx="12" cy="12" r="5"/>
        <path d="M12 3v2M3 12h2M5.6 5.6 7 7M18.4 5.6 17 7" stroke-linecap="round"/></g>
      <path d="M11 27h12a5 5 0 0 0 0-10 7 7 0 0 0-13 2.5A4 4 0 0 0 11 27Z" fill="${SURFACE}"
        stroke="${CLOUD}" stroke-linejoin="round"/>
    </g></svg>`
}

const browser = await chromium.launch()
const page = await browser.newPage()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  await page.setContent(`<body style="margin:0">${svg(icon)}`)
  await page.screenshot({ path: OUT + icon.file, omitBackground: true })
}
await browser.close()
