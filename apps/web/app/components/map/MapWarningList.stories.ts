import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { AREAS } from '../../../test/map-layers-fixture'
import { WARNINGS_NOW, warningFixture } from '../../../test/warnings-fixture'
import MapWarningList from './MapWarningList.vue'

// IMGW's weather warnings for the whole country, with the counties they are for.
const meta = {
  title: 'Map/MapWarningList',
  component: MapWarningList,
  args: {
    names: new Map(AREAS.map(({ code, name }) => [code, name])),
    state: {
      status: 'ready',
      staleSince: null,
      complete: true,
      now: WARNINGS_NOW,
      warnings: [
        warningFixture({ id: 'a', level: 3, event: 'Burze z gradem', counties: ['1261'] }),
        warningFixture()
      ]
    }
  }
} satisfies Meta<typeof MapWarningList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const None: Story = {
  args: {
    state: { status: 'ready', staleSince: null, complete: true, now: WARNINGS_NOW, warnings: [] }
  }
}
export const Failed: Story = {
  args: {
    state: { status: 'error', staleSince: null, complete: true, now: WARNINGS_NOW, warnings: [] }
  }
}
