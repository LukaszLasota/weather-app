import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { archiveFixture } from '../../../test/climate-archive-fixture'
import ClimateCompare from './ClimateCompare.vue'

const a = archiveFixture()
const cooler = (value: number) => Number((value - 1.4).toFixed(2))
const b = archiveFixture({
  years: a.years.map((year, i) => ({
    ...year,
    mean: Number((cooler(year.mean) + Math.cos(i * 1.7) * 0.4).toFixed(2)),
    precipitation: 580
  })),
  trend: {
    perDecade: 0.31,
    reference: { ...a.trend.reference, mean: cooler(a.trend.reference.mean) },
    recent: { ...a.trend.recent, mean: cooler(a.trend.recent.mean) }
  }
})

const meta = {
  title: 'Climate/Comparison',
  component: ClimateCompare,
  args: { a, b, names: { a: 'Kraków', b: 'Suwałki' } },
  render: (args) => ({
    components: { ClimateCompare },
    setup: () => ({ args }),
    template: '<div style="max-width: 60rem"><ClimateCompare v-bind="args" /></div>'
  })
} satisfies Meta<typeof ClimateCompare>

export default meta
type Story = StoryObj<typeof meta>

/** Two cities year by year, and their numbers side by side. */
export const TwoCities: Story = {}
