import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { MIELEC_COUNTY, warningFixture } from '../../../test/warnings-fixture'
import PlaceWarnings from './PlaceWarnings.vue'

// IMGW's warnings at the top of a place's page, by their three levels.
const now = Date.now()
const none = { county: MIELEC_COUNTY, warnings: [], staleSince: null, complete: true, now }
const meta = {
  title: 'Place/PlaceWarnings',
  component: PlaceWarnings,
  args: {
    state: {
      status: 'ready',
      county: MIELEC_COUNTY,
      warnings: [
        warningFixture({ id: '3', level: 3, event: 'Burze z gradem' }, now),
        warningFixture({ id: '2', level: 2, event: 'Intensywne opady deszczu' }, now),
        warningFixture({ id: '1', level: 1, event: 'Silny wiatr' }, now)
      ],
      staleSince: null,
      complete: true,
      now
    }
  }
} satisfies Meta<typeof PlaceWarnings>

export default meta
type Story = StoryObj<typeof meta>

export const Levels: Story = {}
export const None: Story = { args: { state: { ...none, status: 'ready' } } }
export const NotChecked: Story = { args: { state: { ...none, status: 'error' } } }
/** Some of IMGW's list could not be read. */
export const Incomplete: Story = {
  args: { state: { ...none, status: 'ready', complete: false } }
}
export const Loading: Story = { args: { state: { ...none, status: 'loading' } } }
/** IMGW has not answered for two hours: the last list, with its time. */
export const Stale: Story = {
  args: {
    state: {
      ...none,
      status: 'ready',
      warnings: [warningFixture({}, now)],
      staleSince: new Date(now - 2 * 3_600_000).toISOString()
    }
  }
}
