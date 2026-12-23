import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { MAP_START, mapFixture } from '../../../test/map-fixture'
import { mapTimes } from '~/utils/map'
import MapTimeSlider from './MapTimeSlider.vue'

// The hour picker under the map: 48 hours from 15:00 on 23 December 2026.
const meta = {
  title: 'Map/MapTimeSlider',
  component: MapTimeSlider,
  args: { times: mapTimes(mapFixture().cities, MAP_START), playing: false, modelValue: 0 }
} satisfies Meta<typeof MapTimeSlider>

export default meta
type Story = StoryObj<typeof meta>

export const Now: Story = {}
export const Tomorrow: Story = { args: { modelValue: 20 } }
export const Playing: Story = { args: { modelValue: 5, playing: true } }
