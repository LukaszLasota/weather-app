import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import UiCheckbox from './UiCheckbox.vue'
import UiChoiceText from './UiChoiceText.vue'

const meta = {
  title: 'Ui/UiCheckbox',
  component: UiCheckbox,
  args: { modelValue: true },
  render: () => ({
    components: { UiCheckbox, UiChoiceText },
    setup: () => ({ frost: ref(true), wind: ref(false) }),
    template: `<fieldset class="flex flex-col gap-2">
      <legend class="mb-2 font-semibold">Send me</legend>
      <UiCheckbox v-model="frost"><UiChoiceText name="Frost" about="below 0 °C" /></UiCheckbox>
      <UiCheckbox v-model="wind"><UiChoiceText name="Strong wind" /></UiCheckbox>
    </fieldset>`
  })
} satisfies Meta<typeof UiCheckbox>

export default meta
type Story = StoryObj<typeof meta>

export const Boxes: Story = {}
