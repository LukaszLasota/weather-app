import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { airStationsFixture, riversFixture } from '../../../test/map-layers-fixture'
import MapStationPanel from './MapStationPanel.vue'

// The station picked on the map: a river gauge or an air quality station.
const meta = {
  title: 'Map/MapStationPanel',
  component: MapStationPanel,
  args: { station: riversFixture().gauges[1]! }
} satisfies Meta<typeof MapStationPanel>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Air: Story = { args: { station: airStationsFixture().stations[1]! } }
export const WithoutIndex: Story = { args: { station: airStationsFixture().stations[2]! } }
