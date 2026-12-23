import type { Meta, StoryObj } from '@storybook/vue3-vite'
import MapLegend from './MapLegend.vue'

// What the colours of a layer mean: of points, or of areas.
const meta = {
  title: 'Map/MapLegend',
  component: MapLegend,
  args: {
    shape: 'point',
    items: [
      { tone: 'calm', label: 'very good or good', count: 197 },
      { tone: 'warning', label: 'moderate', count: 9 },
      { tone: 'severe', label: 'sufficient', count: 2 },
      { tone: 'bad', label: 'bad or very bad', count: 1 },
      { tone: 'none', label: 'no index', count: 81 }
    ]
  }
} satisfies Meta<typeof MapLegend>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Areas: Story = {
  args: {
    shape: 'area',
    items: [
      { tone: 'warning', label: 'Level 1', count: 42 },
      { tone: 'severe', label: 'Level 2', count: 47 },
      { tone: 'bad', label: 'Level 3', count: 20 }
    ]
  }
}
