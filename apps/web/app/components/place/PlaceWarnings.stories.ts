import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { MIELEC_COUNTY, warningFixture } from '../../../test/warnings-fixture'
import PlaceWarnings from './PlaceWarnings.vue'

// IMGW's warnings at the top of a place's page, by their three levels.
const now = Date.now()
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
      staleSince: null
    }
  }
} satisfies Meta<typeof PlaceWarnings>

export default meta
type Story = StoryObj<typeof meta>

export const Levels: Story = {}
export const None: Story = {
  args: { state: { status: 'ready', county: MIELEC_COUNTY, warnings: [], staleSince: null } }
}
export const NotChecked: Story = {
  args: { state: { status: 'error', county: null, warnings: [], staleSince: null } }
}
