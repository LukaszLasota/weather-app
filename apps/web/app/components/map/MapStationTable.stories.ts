import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { riversFixture } from '../../../test/map-layers-fixture'
import { gaugeName, riverStation } from '~/utils/map-layers'
import MapStationTable from './MapStationTable.vue'

// The stations of a layer as text, the worst first, by voivodeship when asked.
const meta = {
  title: 'Map/MapStationTable',
  component: MapStationTable,
  args: {
    caption: 'IMGW river gauges',
    columns: { name: 'River, gauge', value: 'Level', extra: 'In a day' },
    rows: riversFixture().gauges.map((gauge) => ({
      ...riverStation(gauge),
      name: gaugeName(gauge),
      value: gauge.reading ? `${gauge.reading.level} cm` : 'no measurement',
      word: gauge.reading?.state === 'warning' ? 'warning' : null,
      extra: '—'
    }))
  }
} satisfies Meta<typeof MapStationTable>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
