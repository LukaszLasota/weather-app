import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { placeFixture } from '../../../test/dashboard-fixture'
import DashboardStart from './DashboardStart.vue'

// The first visit to the dashboard, with a place to begin with and without one.
const meta = {
  title: 'Dashboard/DashboardStart',
  component: DashboardStart,
  args: { ready: true },
  beforeEach: () => {
    usePlacesStore().clear()
    useDashboardStore().clear()
  }
} satisfies Meta<typeof DashboardStart>

export default meta
type Story = StoryObj<typeof meta>

export const WithPlace: Story = {
  play: () => {
    usePlacesStore().add(placeFixture(3094802, { pl: 'Kraków', en: 'Kraków' }))
  }
}
export const WithoutPlace: Story = {}
export const BeforeHydration: Story = { args: { ready: false } }
