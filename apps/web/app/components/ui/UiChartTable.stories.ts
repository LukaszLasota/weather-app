import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiChartTable from './UiChartTable.vue'

const meta = {
  title: 'Ui/UiChartTable',
  component: UiChartTable,
  args: {
    caption: 'High temperature',
    columns: [{ label: 'Day' }, { label: 'Forecast' }, { label: 'Verdict', words: true }],
    rows: [
      { key: 1, cells: ['today', '8.4 °C', { text: 'warmer than usual', tone: 'text-warm' }] },
      { key: 2, cells: ['tomorrow', '2.1 °C', { text: 'normal', tone: 'text-muted' }] }
    ]
  },
  render: (args) => ({
    components: { UiChartTable },
    setup: () => ({ args }),
    template: `<div class="flex max-w-3xl flex-col gap-3">
      <UiChartTable v-bind="args"><p class="text-caption text-muted">The legend</p></UiChartTable>
    </div>`
  })
} satisfies Meta<typeof UiChartTable>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}
/** While the data load, there is nothing to open. */
export const WithoutData: Story = { args: { rows: null } }
