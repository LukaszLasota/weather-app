import type { Meta, StoryObj } from '@storybook/vue3-vite'
import type { MapCityValue } from '~/utils/map'
import CityMarker from './CityMarker.vue'

const city = (temperature: number | null, precipitation: number | null): MapCityValue => ({
  id: 3094802,
  name: 'Kraków',
  latitude: 50.06143,
  longitude: 19.93658,
  hour: { temperature, precipitation }
})

// The map's city button in every colour band, and without data.
const meta = {
  title: 'Map/CityMarker',
  component: CityMarker,
  args: { city: city(6.4, 0), time: '2026-12-23T15:00' }
} satisfies Meta<typeof CityMarker>

export default meta
type Story = StoryObj<typeof meta>

export const Freezing: Story = { args: { city: city(-7.2, 0) } }
export const Cold: Story = {}
export const Mild: Story = { args: { city: city(14.8, 0) } }
export const Warm: Story = { args: { city: city(24.1, 0) } }
export const Hot: Story = { args: { city: city(33.3, 0) } }
export const Raining: Story = { args: { city: city(6.4, 1.2) } }
export const NoData: Story = { args: { city: { ...city(null, null), hour: null } } }
