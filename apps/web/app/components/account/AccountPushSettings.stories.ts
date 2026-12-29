import type { Meta, StoryObj } from '@storybook/vue3-vite'
import type { PushSettings, SavedPlace } from '@weatherhub/shared'
import { usePlacesStore } from '~/stores/places'
import { withApi } from '../../../test/story-api'
import AccountPushSettings from './AccountPushSettings.vue'

const place = (id: number, name: string, latitude: number, longitude: number): SavedPlace => ({
  id,
  names: { pl: name },
  admin1: null,
  country: id === 3 ? 'Czechy' : 'Polska',
  latitude,
  longitude
})
const PLACES = [
  place(1, 'Kraków', 50.06, 19.94),
  place(2, 'Mielec', 50.29, 21.42),
  place(3, 'Praga', 50.09, 14.42)
]
const COUNTIES = [
  { code: '1261', name: 'Kraków', voivodeship: '12' },
  { code: '1811', name: 'mielecki', voivodeship: '18' },
  null
]
const DONE = () => new Response(null, { status: 204 })

const meta = {
  title: 'Account/AccountPushSettings',
  component: AccountPushSettings,
  args: { accountId: 'account-1', saved: { places: [1, 2], warnings: 1, weather: [] } }
} satisfies Meta<typeof AccountPushSettings>

export default meta
type Story = StoryObj<typeof meta>

const showing = (
  places: SavedPlace[],
  saved: PushSettings | null = meta.args.saved as PushSettings,
  save: () => Response = DONE
): Story => ({
  args: { saved },
  decorators: [
    withApi(
      {
        counties: () => ({ counties: COUNTIES.slice(0, places.length) }),
        'account/push/settings': save
      },
      () => usePlacesStore().replace(places)
    )
  ]
})

export const Chosen = showing(PLACES)
/** Nothing would come. */
export const Nothing = showing(PLACES, { places: [], warnings: 2, weather: [] })
export const NoPlaces = showing([])
/** Any change is taken back, and can be tried again. */
export const NotSaved = showing(PLACES, { places: [1], warnings: 3, weather: [] }, () =>
  Response.json({ error: 'accounts_unavailable' }, { status: 503 })
)
