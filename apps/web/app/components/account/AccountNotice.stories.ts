import type { Meta, StoryObj } from '@storybook/vue3-vite'
import type { SavedPlace } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import AccountNotice from './AccountNotice.vue'

const place = (id: number, pl: string, en: string): SavedPlace => ({
  id,
  names: { pl, en },
  admin1: null,
  country: null,
  latitude: 50,
  longitude: 20
})

const meta = {
  title: 'Account/AccountNotice',
  component: AccountNotice
} satisfies Meta<typeof AccountNotice>

export default meta
type Story = StoryObj<typeof meta>
type Notice = ReturnType<typeof useAccountStore>['notice']

/** The note lives in the store: closing it empties that. */
const showing = (notice: Notice): Story => ({
  render: () => ({
    components: { AccountNotice },
    setup: () => void (useAccountStore().notice = notice),
    template: '<AccountNotice />'
  })
})

/** After the first sign-in in a browser with a list of its own. */
export const Joined = showing({ kind: 'joined', added: 3, dropped: [] })
/** The two lists together are longer than a list may be. */
export const NotAllFit = showing({
  kind: 'joined',
  added: 2,
  dropped: [place(1, 'Kraków', 'Krakow'), place(2, 'Gdańsk', 'Gdansk')]
})
/** The session ended by itself, with changes that were not saved yet. */
export const Lost = showing({ kind: 'lost' })
