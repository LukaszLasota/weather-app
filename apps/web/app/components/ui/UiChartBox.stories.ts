import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiChartBox from './UiChartBox.vue'

const meta = {
  title: 'Ui/UiChartBox',
  component: UiChartBox,
  args: { description: 'High temperature, the next 7 days: from 5 to 9 °C.' },
  render: (args) => ({
    components: { UiChartBox },
    setup: () => ({ args }),
    template: `<UiChartBox v-bind="args" class="h-40 max-w-3xl">
      <svg viewBox="0 0 70 40" preserveAspectRatio="none" class="size-full text-accent">
        <polyline points="0,30 10,22 20,26 30,12 40,16 50,6 60,14 70,10" fill="none" stroke="currentColor" />
      </svg>
    </UiChartBox>`
  })
} satisfies Meta<typeof UiChartBox>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
/** While the data load, or the chart's code. */
export const Empty: Story = { args: { description: null } }
