import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiSkeleton from './UiSkeleton.vue'

const meta = {
  title: 'Ui/UiSkeleton',
  component: UiSkeleton,
  args: { width: '100%', height: '1rem' },
  render: (args) => ({
    components: { UiSkeleton },
    setup: () => ({ args }),
    template: '<div style="max-width: 24rem"><UiSkeleton v-bind="args" /></div>'
  })
} satisfies Meta<typeof UiSkeleton>

export default meta
type Story = StoryObj<typeof meta>

export const TextLine: Story = {}
export const Block: Story = { args: { width: '12rem', height: '6rem' } }
/** A card while the forecast loads. */
export const CardPlaceholder: Story = {
  render: () => ({
    components: { UiSkeleton },
    template: `<div style="max-width: 24rem; display: grid; gap: .75rem">
      <UiSkeleton width="40%" height="1.5rem" />
      <UiSkeleton width="100%" />
      <UiSkeleton width="80%" />
    </div>`
  })
}
