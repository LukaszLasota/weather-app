import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import UiField from './UiField.vue'

const meta = {
  title: 'Ui/UiField',
  component: UiField,
  args: { label: 'Name', modelValue: '' },
  render: (args) => ({
    components: { UiField },
    setup: () => ({ args, value: ref(args.modelValue) }),
    template: '<UiField v-bind="args" v-model="value" class="max-w-form" />'
  })
} satisfies Meta<typeof UiField>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}
export const WithHint: Story = { args: { hint: 'As it should appear on your account.' } }
/** The box is marked as wrong and the reason is read out with it. */
export const Wrong: Story = {
  args: { label: 'E-mail address', modelValue: 'jan', error: 'Enter the full address.' }
}
