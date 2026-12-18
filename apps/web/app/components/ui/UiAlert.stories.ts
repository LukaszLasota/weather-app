import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiAlert from './UiAlert.vue'

const meta = {
  title: 'Ui/UiAlert',
  component: UiAlert,
  args: { tone: 'info' },
  argTypes: { tone: { control: 'inline-radio', options: ['info', 'warning', 'error'] } },
  render: (args) => ({
    components: { UiAlert },
    setup: () => ({ args }),
    template: `<UiAlert v-bind="args">
      <template #title>Forecast unavailable</template>
      Open-Meteo did not answer. The last saved forecast is shown.
    </UiAlert>`
  })
} satisfies Meta<typeof UiAlert>

export default meta
type Story = StoryObj<typeof meta>

export const Info: Story = {}
export const Warning: Story = { args: { tone: 'warning' } }
export const Error: Story = { args: { tone: 'error' } }
/** A warning that appears at once with its text: role="alert". */
export const UrgentWarning: Story = { args: { tone: 'warning', urgent: true } }
export const WithoutTitle: Story = {
  render: (args) => ({
    components: { UiAlert },
    setup: () => ({ args }),
    template: '<UiAlert v-bind="args">Saved places stay on this device only.</UiAlert>'
  })
}
