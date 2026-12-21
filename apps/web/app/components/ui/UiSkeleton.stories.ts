import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiSkeleton from './UiSkeleton.vue'

const meta = {
  title: 'Ui/UiSkeleton',
  component: UiSkeleton,
  render: () => ({
    components: { UiSkeleton },
    template: '<div class="max-w-96"><UiSkeleton class="h-lh w-full" /></div>'
  })
} satisfies Meta<typeof UiSkeleton>

export default meta
type Story = StoryObj<typeof meta>

export const TextLine: Story = {}
export const Block: Story = {
  render: () => ({ components: { UiSkeleton }, template: '<UiSkeleton class="h-24 w-48" />' })
}
/** A card while the forecast loads. */
export const CardPlaceholder: Story = {
  render: () => ({
    components: { UiSkeleton },
    template: `<div class="grid max-w-96 gap-3">
      <UiSkeleton class="h-lh w-2/5 font-display text-lg" />
      <UiSkeleton class="h-lh w-full" />
      <UiSkeleton class="h-lh w-4/5" />
    </div>`
  })
}
