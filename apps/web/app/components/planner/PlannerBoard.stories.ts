import type { Meta, StoryObj } from '@storybook/vue3-vite'
import {
  PLANNER_NOW,
  badTomorrow,
  plannerAir,
  plannerForecast
} from '../../../test/planner-fixture'
import { plannerDays } from '~/utils/planner'
import PlannerBoard from './PlannerBoard.vue'
import PlannerRules from './PlannerRules.vue'

// The best hours of a day in April. Under 1024 px each activity opens under
// its row, above that beside the list.
const days = plannerDays(plannerForecast(), plannerAir(), PLANNER_NOW)
const bad = plannerDays(plannerForecast(badTomorrow), plannerAir(), PLANNER_NOW)

const meta = {
  title: 'Planner/PlannerBoard',
  component: PlannerBoard,
  args: { day: days[1]! }
} satisfies Meta<typeof PlannerBoard>

export default meta
type Story = StoryObj<typeof meta>

export const Tomorrow: Story = {}
/** The hours gone by keep their room, so 18:00 is at the same place on every day. */
export const TodayFromTwo: Story = { args: { day: days[0]! } }
export const BadDay: Story = { args: { day: bad[1]! } }
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } }
}
/** The limits of the ratings, under the list on the page. */
export const Rules: Story = {
  render: () => ({
    components: { PlannerRules },
    template: '<div class="max-w-2xl"><PlannerRules open /></div>'
  })
}
