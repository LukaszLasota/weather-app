import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiIconButton from './UiIconButton.vue'

const icon = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>`

const meta = {
  title: 'Ui/UiIconButton',
  component: UiIconButton,
  args: { label: 'Dark mode' },
  render: (args) => ({
    components: { UiIconButton },
    setup: () => ({ args }),
    template: `<UiIconButton v-bind="args">${icon}</UiIconButton>`
  })
} satisfies Meta<typeof UiIconButton>

export default meta
type Story = StoryObj<typeof meta>

/** A plain action: no aria-pressed. */
export const Action: Story = {}
/** A toggle: aria-pressed="false". */
export const ToggleOff: Story = { args: { pressed: false } }
/** A toggle: aria-pressed="true". */
export const ToggleOn: Story = { args: { pressed: true } }
