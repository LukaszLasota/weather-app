import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { DashboardTile, SavedPlace } from '@weatherhub/shared'
import App from '~/app.vue'
import { DASHBOARD_KEY } from '~/stores/dashboard'
import { airFixture } from './air-fixture'
import { climateFixture } from './climate-fixture'
import { placeFixture } from './dashboard-fixture'
import { forecastFixture } from './forecast-fixture'
import { gaugeFixture, nearestGaugeFixture } from './rivers-fixture'

// The dashboard's page in the whole app, for its component tests.

export const KRAKOW = placeFixture(3094802, { pl: 'Kraków', en: 'Kraków' })
export const OSLO: SavedPlace = {
  ...placeFixture(3143244, { pl: 'Oslo', en: 'Oslo' }),
  country: 'Norway',
  latitude: 59.91,
  longitude: 10.75
}

/** What the tiles ask for, apart from the warnings. */
export function answerTiles() {
  registerEndpoint('/api/forecast', () => forecastFixture())
  registerEndpoint('/api/climate', () => climateFixture())
  registerEndpoint('/api/air', () => airFixture({}, Date.now()))
  registerEndpoint('/api/rivers/nearest', () =>
    nearestGaugeFixture(gaugeFixture({}, Date.now()), { now: Date.now() })
  )
}

/** Puts a value in storage as another tab would, so the store picks it up. */
export function store(key: string, value: unknown) {
  const raw = value === null ? null : JSON.stringify(value)
  if (raw === null) localStorage.removeItem(key)
  else localStorage.setItem(key, raw)
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: raw }))
}
export const kept = () => JSON.parse(localStorage.getItem(DASHBOARD_KEY) ?? 'null') as unknown
export const keep = (tiles: DashboardTile[]) =>
  store(DASHBOARD_KEY, { owner: null, tiles, shared: null })

export async function open(route = '/en/dashboard') {
  const wrapper = await mountSuspended(App, { route, attachTo: document.body })
  const main = wrapper.get('main')
  const text = () => main.text().replaceAll('\u00a0', ' ')
  const tiles = () => main.findAll('ul > li h2').map((h2) => h2.text())
  return { wrapper, main, text, tiles }
}
