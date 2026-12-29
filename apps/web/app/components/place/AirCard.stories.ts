import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { airFixture } from '../../../test/air-fixture'
import AirCard from './AirCard.vue'

// The air quality on a place's page: the model, and the nearest Polish station.
const now = Date.now()
const air = airFixture({}, now)
const meta = {
  title: 'Place/AirCard',
  component: AirCard,
  args: { air, status: 'ready', utcOffsetSeconds: 3600 },
  decorators: [() => ({ template: '<div class="max-w-sm"><story /></div>' })]
} satisfies Meta<typeof AirCard>

export default meta
type Story = StoryObj<typeof meta>

export const Fair: Story = {}
export const VeryPoor: Story = {
  args: {
    air: {
      ...air,
      model: { ...air.model!, europeanAqi: 92, pm25: 61.2, pm10: 88 },
      station: { ...air.station!, reading: { ...air.station!.reading!, index: 4 } }
    }
  }
}
export const Abroad: Story = { args: { air: { ...air, station: null } } }
export const StationOnly: Story = { args: { air: { ...air, model: null } } }
export const Failed: Story = { args: { air: null, status: 'error' } }
export const Loading: Story = { args: { air: null, status: 'loading' } }
