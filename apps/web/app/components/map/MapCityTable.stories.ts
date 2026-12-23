import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { MAP_START, mapFixture } from '../../../test/map-fixture'
import { cityValues } from '~/utils/map'
import MapCityTable from './MapCityTable.vue'

// The map as text; Toruń has no forecast.
const meta = {
  title: 'Map/MapCityTable',
  component: MapCityTable,
  args: { cities: cityValues(mapFixture().cities, MAP_START), time: '2026-12-23T15:00' }
} satisfies Meta<typeof MapCityTable>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
