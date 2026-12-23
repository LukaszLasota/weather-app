import type { Meta, StoryObj } from '@storybook/vue3-vite'
import MapLayerSwitch from './MapLayerSwitch.vue'

// What the map shows, one layer at a time.
const meta = {
  title: 'Map/MapLayerSwitch',
  component: MapLayerSwitch,
  args: { modelValue: 'weather' }
} satisfies Meta<typeof MapLayerSwitch>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
