import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TileTools from './TileTools.vue'

// The buttons under a tile while the layout is being changed.
const meta = {
  title: 'Dashboard/TileTools',
  component: TileTools,
  args: { name: 'Now, Kraków', index: 1, count: 3, size: 'small' },
  argTypes: { size: { control: 'inline-radio', options: ['small', 'wide'] } },
  render: (args) => ({
    components: { TileTools },
    setup: () => ({ args }),
    template: '<div class="max-w-xs overflow-hidden p-4"><TileTools v-bind="args" /></div>'
  })
} satisfies Meta<typeof TileTools>

export default meta
type Story = StoryObj<typeof meta>

export const Small: Story = {}
export const Wide: Story = { args: { size: 'wide' } }
/** An arrow that leads nowhere keeps its place and the focus. */
export const First: Story = { args: { index: 0 } }
export const Last: Story = { args: { index: 2 } }
