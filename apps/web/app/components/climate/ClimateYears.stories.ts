import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { archiveFixture } from '../../../test/climate-archive-fixture'
import ClimateArchiveRecords from './ClimateArchiveRecords.vue'
import ClimateYears from './ClimateYears.vue'

const meta = {
  title: 'Climate/Archive',
  component: ClimateYears,
  args: { archive: archiveFixture() },
  render: (args) => ({
    components: { ClimateYears, ClimateArchiveRecords },
    setup: () => ({ args }),
    template: `<div style="max-width: 60rem; display: flex; flex-direction: column; gap: 1.5rem">
      <ClimateYears v-bind="args" />
      <ClimateArchiveRecords v-bind="args" />
    </div>`
  })
} satisfies Meta<typeof ClimateYears>

export default meta
type Story = StoryObj<typeof meta>

/** Every year since 1940 with the trend, and the records of them all. */
export const YearsAndRecords: Story = {}
