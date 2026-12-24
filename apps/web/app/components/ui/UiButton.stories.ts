import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiButton from './UiButton.vue'

const meta = {
  title: 'Ui/UiButton',
  component: UiButton,
  args: { variant: 'secondary', type: 'button' },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'danger'] },
    type: { control: 'inline-radio', options: ['button', 'submit'] }
  },
  render: (args) => ({
    components: { UiButton },
    setup: () => ({ args }),
    template: '<UiButton v-bind="args">Search</UiButton>'
  })
} satisfies Meta<typeof UiButton>

export default meta
type Story = StoryObj<typeof meta>

/** The main action of a view. */
export const Primary: Story = { args: { variant: 'primary' } }
export const Secondary: Story = {}
/** What cannot be undone. */
export const Danger: Story = { args: { variant: 'danger' } }
export const Disabled: Story = {
  render: (args) => ({
    components: { UiButton },
    setup: () => ({ args }),
    template: '<UiButton v-bind="args" disabled>Search</UiButton>'
  })
}
