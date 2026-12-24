import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import PasswordField from './PasswordField.vue'

const meta = {
  title: 'Account/PasswordField',
  component: PasswordField,
  args: { modelValue: 'coffee with milk' },
  render: (args) => ({
    components: { PasswordField },
    setup: () => ({ args, value: ref(args.modelValue) }),
    template: '<PasswordField v-bind="args" v-model="value" />'
  })
} satisfies Meta<typeof PasswordField>

export default meta
type Story = StoryObj<typeof meta>

/** For signing in: password managers fill it in. */
export const Current: Story = {}
/** For choosing one: says how long it has to be, and password managers offer a new one. */
export const Fresh: Story = { args: { fresh: true, label: 'New password' } }
export const TooShort: Story = {
  args: { fresh: true, modelValue: 'coffee', error: 'The password needs at least 10 characters.' }
}
