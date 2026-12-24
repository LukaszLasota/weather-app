import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiButton from './UiButton.vue'
import UiConfirm from './UiConfirm.vue'

const meta = {
  title: 'Ui/UiConfirm',
  component: UiConfirm,
  args: { title: 'Delete the account?', confirm: 'Delete', cancel: 'Cancel' },
  render: (args) => ({
    components: { UiButton, UiConfirm },
    setup: () => ({ args }),
    template: `<UiConfirm v-bind="args">
      <template #trigger><UiButton variant="danger">Delete the account…</UiButton></template>
      <p>Your places and settings go with it. This cannot be undone.</p>
    </UiConfirm>`
  })
} satisfies Meta<typeof UiConfirm>

export default meta
type Story = StoryObj<typeof meta>

/** Open it: focus starts on "Cancel", Escape closes it. */
export const Default: Story = {}
