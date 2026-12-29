import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { asOfToday } from '../../../test/story-api'
import { airFixture } from '../../../test/air-fixture'
import { forecastFixture } from '../../../test/forecast-fixture'
import PlannerCard from './PlannerCard.vue'

// The way from the forecast of a place to its planner. The days are moved to
// now, so what is best changes with the hour it is looked at.
const meta = {
  title: 'Planner/PlannerCard',
  component: PlannerCard,
  args: {
    forecast: asOfToday(forecastFixture(), '2026-12-17'),
    air: airFixture({}, Date.now()),
    airStatus: 'ready',
    to: '/en/place/3094802-krakow/planner'
  },
  decorators: [() => ({ template: '<div class="max-w-3xl"><story /></div>' })]
} satisfies Meta<typeof PlannerCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const WithoutSmog: Story = { args: { air: null, airStatus: 'error' } }
export const Loading: Story = { args: { forecast: null, air: null, airStatus: 'loading' } }
