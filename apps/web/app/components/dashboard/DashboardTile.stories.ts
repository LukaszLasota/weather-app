import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { type SavedPlace, TILE_KINDS } from '@weatherhub/shared'
import { clearSharedForecasts } from '~/composables/useForecast'
import { RIVER_WARNINGS_LOADING, WARNINGS_LOADING } from '~/composables/usePlaceWarnings'
import { airFixture } from '../../../test/air-fixture'
import { archiveFixture } from '../../../test/climate-archive-fixture'
import { climateFixture } from '../../../test/climate-fixture'
import { placeFixture } from '../../../test/dashboard-fixture'
import { forecastFixture } from '../../../test/forecast-fixture'
import { gaugeFixture, nearestGaugeFixture } from '../../../test/rivers-fixture'
import { type StoryApi, asOfToday, withApi } from '../../../test/story-api'
import { KRAKOW_COUNTY, warningFixture } from '../../../test/warnings-fixture'
import DashboardTile from './DashboardTile.vue'

// The eight kinds of tiles, small and wide, each asking for its own data.
const now = Date.now()
const KRAKOW: SavedPlace = {
  ...placeFixture(3094802, { pl: 'Kraków', en: 'Kraków' }),
  latitude: 50.06143,
  longitude: 19.93658
}
const OSLO: SavedPlace = {
  ...placeFixture(3143244, { pl: 'Oslo', en: 'Oslo' }),
  country: 'Norway',
  latitude: 59.91273,
  longitude: 10.74609
}
const API: StoryApi = {
  forecast: () => asOfToday(forecastFixture(), '2026-12-17'),
  climate: () => asOfToday(climateFixture(), '2026-12-20'),
  air: () => airFixture({}, now),
  'rivers/nearest': () => nearestGaugeFixture(gaugeFixture({}, now), { now }),
  'climate/archive/3094802': () => archiveFixture()
}
const down = () => Response.json({ statusCode: 503, error: 'source_unavailable' }, { status: 503 })
const DOWN: StoryApi = Object.fromEntries(Object.keys(API).map((path) => [path, down]))

/** The warnings, which the board asks for. */
const imgw = {
  at: () => ({
    ...WARNINGS_LOADING,
    status: 'ready' as const,
    county: KRAKOW_COUNTY,
    now,
    warnings: [warningFixture({}, now)]
  }),
  riversAt: () => ({
    ...RIVER_WARNINGS_LOADING,
    status: 'ready' as const,
    voivodeship: '12' as const,
    now
  }),
  retry: () => {}
}
const each = (size: 'small' | 'wide', place = KRAKOW) =>
  TILE_KINDS.map((kind) => ({ kind, size, place }))

const meta = {
  title: 'Dashboard/DashboardTile',
  component: DashboardTile,
  args: { tile: { kind: 'now', size: 'small', place: KRAKOW }, imgw },
  render: () => ({
    components: { DashboardTile },
    setup: () => ({ tiles: [...each('small'), ...each('wide')], imgw }),
    template: `<ul class="grid grid-dashboard gap-4">
      <DashboardTile v-for="tile in tiles" :key="tile.kind + tile.size" :tile="tile" :imgw="imgw" />
    </ul>`
  }),
  decorators: [withApi(API, clearSharedForecasts)]
} satisfies Meta<typeof DashboardTile>

export default meta
type Story = StoryObj<typeof meta>

const one: Story['render'] = (args) => ({
  components: { DashboardTile },
  setup: () => ({ args }),
  template: '<ul class="max-w-xs"><DashboardTile v-bind="args" /></ul>'
})

export const EveryKind: Story = {}
export const Loading: Story = { render: one, decorators: [withApi({}, clearSharedForecasts)] }
export const Failed: Story = { render: one, decorators: [withApi(DOWN, clearSharedForecasts)] }
export const NotInPoland: Story = {
  render: one,
  args: { tile: { kind: 'river', size: 'small', place: OSLO } }
}
