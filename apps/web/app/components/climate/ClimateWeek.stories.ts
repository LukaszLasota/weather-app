import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { climateFixture } from '../../../test/climate-fixture'
import ClimatePast from './ClimatePast.vue'
import ClimateWeek from './ClimateWeek.vue'

// The climate page's two charts, for Kraków on 2026-12-20.
const meta = {
  title: 'Climate/Charts',
  component: ClimateWeek,
  args: { climate: climateFixture() },
  render: (args) => ({
    components: { ClimateWeek, ClimatePast },
    setup: () => ({ args }),
    template: `<div style="max-width: 60rem; display: flex; flex-direction: column; gap: 1.5rem">
      <ClimateWeek v-bind="args" />
      <ClimatePast v-bind="args" />
    </div>`
  })
} satisfies Meta<typeof ClimateWeek>

export default meta
type Story = StoryObj<typeof meta>

export const WeekAndPast: Story = {}
