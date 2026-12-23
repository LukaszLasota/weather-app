import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { gaugeFixture } from '../../../test/rivers-fixture'
import { droughtFixture, riseFixture } from '../../../test/warnings-fixture'
import RiverCard from './RiverCard.vue'
import RiverWarnings from '../weather/RiverWarnings.vue'

// The nearest river gauge on a place's page, with IMGW's river warnings.
const now = Date.now()
const reading = gaugeFixture({}, now).reading!
const meta = {
  title: 'Place/RiverCard',
  component: RiverCard,
  args: { gauge: gaugeFixture({}, now), status: 'ready' },
  render: (args) => ({
    components: { RiverCard, RiverWarnings },
    setup: () => ({
      args,
      warnings: {
        status: 'ready',
        voivodeship: '12',
        warnings: [
          riseFixture({}, now),
          droughtFixture({ id: '1' }, now),
          droughtFixture({ id: '2' }, now)
        ],
        staleSince: null,
        complete: true,
        now
      }
    }),
    template:
      '<div class="max-w-sm"><RiverCard v-bind="args"><RiverWarnings :state="warnings" /></RiverCard></div>'
  })
} satisfies Meta<typeof RiverCard>

export default meta
type Story = StoryObj<typeof meta>

export const Falling: Story = {}
export const WarningLevel: Story = {
  args: {
    gauge: gaugeFixture(
      { reading: { ...reading, level: 512, state: 'warning', change24h: 64 } },
      now
    )
  }
}
export const AlarmLevel: Story = {
  args: {
    gauge: gaugeFixture({ reading: { ...reading, level: 731, state: 'alarm', change24h: 2 } }, now)
  }
}
/** By the sea IMGW names no river; it has not answered for a while either. */
export const NoRiver: Story = {
  args: { gauge: gaugeFixture({ name: 'Gdańsk', river: null }, now), stale: true }
}
export const Silent: Story = { args: { gauge: gaugeFixture({ reading: null }, now) } }
export const NoGaugeNear: Story = { args: { gauge: null } }
export const Failed: Story = { args: { gauge: null, status: 'error' } }
export const Loading: Story = { args: { gauge: null, status: 'loading' } }
