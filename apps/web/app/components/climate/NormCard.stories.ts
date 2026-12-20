import type { ClimateResponse } from '@weatherhub/shared'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ApiFailure } from '~/utils/api'
import { climateFixture } from '../../../test/climate-fixture'
import NormCard from './NormCard.vue'

// Kraków on 2026-12-20, as production answered, in each state of the normals.
const krakow = climateFixture()
const withNormals = (normals: ClimateResponse['normals'], keep = true): ClimateResponse => ({
  ...krakow,
  normals,
  days: keep ? krakow.days : krakow.days.map((day) => ({ ...day, normal: null }))
})

const meta = {
  title: 'Climate/NormCard',
  component: NormCard,
  args: { climate: krakow, status: 'ready', climateLink: '#' },
  render: (args) => ({
    components: { NormCard },
    setup: () => ({ args }),
    template: '<div style="max-width: 48rem"><NormCard v-bind="args" /></div>'
  })
} satisfies Meta<typeof NormCard>

export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}
/** A NASA POWER stand-in while the ERA5 cell is prepared. */
export const StandIn: Story = {
  args: {
    climate: withNormals({
      status: 'ready',
      source: 'power',
      period: { from: 1991, to: 2020 },
      cell: { latitude: 50, longitude: 20 },
      pending: true
    })
  }
}
export const Preparing: Story = {
  args: { climate: withNormals({ status: 'preparing' }, false) }
}
export const Unavailable: Story = {
  args: {
    climate: withNormals({ status: 'unavailable', retryAt: '2026-12-20T13:05:00.000Z' }, false)
  }
}
export const Loading: Story = { args: { climate: null, status: 'loading' } }
export const Failed: Story = {
  args: { climate: null, status: 'error', failure: new ApiFailure('unavailable') }
}
