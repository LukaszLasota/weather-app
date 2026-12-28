import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import UiChoice from './UiChoice.vue'

const meta = {
  title: 'Ui/UiChoice',
  // A generic component, which Storybook's types cannot read.
  component: UiChoice as unknown as object,
  args: { round: false },
  render: (args) => ({
    components: { UiChoice },
    setup: () => ({ args, picked: ref('small') }),
    template: `<fieldset class="flex flex-wrap gap-2">
      <legend class="mb-2 font-semibold">Width</legend>
      <UiChoice v-model="picked" v-bind="args" name="width" value="small">Small</UiChoice>
      <UiChoice v-model="picked" v-bind="args" name="width" value="wide">Wide</UiChoice>
      <UiChoice v-model="picked" v-bind="args" name="width" value="full" disabled>Full</UiChoice>
    </fieldset>`
  })
} satisfies Meta<{ round: boolean }>

export default meta
type Story = StoryObj<typeof meta>

export const Boxes: Story = {}
export const Pills: Story = { args: { round: true } }
