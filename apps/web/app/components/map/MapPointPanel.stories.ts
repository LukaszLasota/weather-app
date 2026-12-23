import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { forecastFixture, krakow } from '../../../test/forecast-fixture'
import { ApiFailure } from '~/utils/api'
import MapPointPanel from './MapPointPanel.vue'

// The weather now at the place chosen on the map.
const meta = {
  title: 'Map/MapPointPanel',
  component: MapPointPanel,
  args: {
    slug: '3094802',
    place: krakow,
    forecast: forecastFixture(),
    status: 'ready',
    failure: null
  }
} satisfies Meta<typeof MapPointPanel>

export default meta
type Story = StoryObj<typeof meta>

export const City: Story = {}
export const PointAtSea: Story = {
  args: {
    slug: '@54.9,18.9',
    place: {
      id: null,
      name: '54.9° N, 18.9° E',
      admin1: null,
      country: null,
      latitude: 54.9,
      longitude: 18.9
    }
  }
}
export const Loading: Story = { args: { place: null, forecast: null, status: 'loading' } }
export const Failed: Story = {
  args: { forecast: null, status: 'error', failure: new ApiFailure('rate_limited', 30) }
}
export const NotFound: Story = { args: { place: null, forecast: null, status: 'not_found' } }
