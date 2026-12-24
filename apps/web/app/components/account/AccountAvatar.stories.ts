import type { Meta, StoryObj } from '@storybook/vue3-vite'
import AccountAvatar from './AccountAvatar.vue'

const photo = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#9cc3e6"/><circle cx="48" cy="38" r="18" fill="#fff"/><path d="M12 96c4-26 18-36 36-36s32 10 36 36z" fill="#fff"/></svg>'
)}`
const account = { name: 'Jan Kowalski', email: 'jan@example.com', image: null }

const meta = {
  title: 'Account/AccountAvatar',
  component: AccountAvatar,
  args: { account },
  // It fills the place it is given.
  render: (args) => ({
    components: { AccountAvatar },
    setup: () => ({ args }),
    template: '<span class="block size-16 text-xl"><AccountAvatar v-bind="args" /></span>'
  })
} satisfies Meta<typeof AccountAvatar>

export default meta
type Story = StoryObj<typeof meta>

export const Initials: Story = {}
export const Photo: Story = { args: { account: { ...account, image: photo } } }
/** Initials again: the photo's address gives no image. */
export const BrokenPhoto: Story = { args: { account: { ...account, image: 'data:,' } } }
/** An account without a name: the first letter of the address. */
export const NoName: Story = { args: { account: { ...account, name: '' } } }
