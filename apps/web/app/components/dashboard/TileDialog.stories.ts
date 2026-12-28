import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { TILE_KINDS, type TileKind } from '@weatherhub/shared'
import { ref } from 'vue'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { placeFixture, tileFixture } from '../../../test/dashboard-fixture'
import UiButton from '../ui/UiButton.vue'
import TileDialog from './TileDialog.vue'

// The window that adds a tile or changes one. "Add" really puts it on the
// dashboard here, which only this story keeps.
const KRAKOW = placeFixture(3094802, { pl: 'Kraków', en: 'Kraków' })
const OSLO = {
  ...placeFixture(3143244, { pl: 'Oslo', en: 'Oslo' }),
  country: 'Norway',
  latitude: 59.91273,
  longitude: 10.74609
}

const meta = {
  title: 'Dashboard/TileDialog',
  component: TileDialog,
  args: { modelValue: true },
  beforeEach: () => {
    usePlacesStore().clear()
    useDashboardStore().clear()
    for (const place of [KRAKOW, OSLO]) usePlacesStore().add(place)
  },
  render: ({ tile }) => ({
    components: { TileDialog, UiButton },
    setup: () => ({ tile, open: ref(true) }),
    template: `<UiButton aria-haspopup="dialog" @click="open = true">Open</UiButton>
      <TileDialog v-model="open" :tile="tile" @done="open = false" />`
  })
} satisfies Meta<typeof TileDialog>

export default meta
type Story = StoryObj<typeof meta>

const changing = (kind: TileKind): Story => ({
  args: { tile: { kind, size: 'small', place: KRAKOW } }
})

export const Adding: Story = {}
export const Changing: Story = changing('days')
/** IMGW warns about Poland only: Oslo cannot be picked. */
export const NotForEveryPlace: Story = changing('warnings')
/** The archive since 1940 is there for the cities of the map. */
export const Climate: Story = changing('climate')
export const NoRoom: Story = {
  beforeEach: () => {
    for (const id of [1, 2])
      for (const kind of TILE_KINDS.filter((one) => one !== 'climate' && one !== 'river'))
        useDashboardStore().add(tileFixture(kind, id))
  }
}
