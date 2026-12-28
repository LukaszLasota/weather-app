import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { nextTick, ref, useTemplateRef } from 'vue'
import UiButton from './UiButton.vue'
import UiDialog from './UiDialog.vue'

const meta = {
  title: 'Ui/UiDialog',
  component: UiDialog,
  args: { modelValue: false, title: 'Add a tile', close: 'Close' },
  render: ({ title, close }) => ({
    components: { UiButton, UiDialog },
    setup() {
      const opener = useTemplateRef<InstanceType<typeof UiButton>>('opener')
      // Whoever opens it takes the focus back.
      const onClosed = () => nextTick(() => (opener.value?.$el as HTMLElement).focus())
      return { title, close, open: ref(false), onClosed }
    },
    template: `<UiButton ref="opener" aria-haspopup="dialog" @click="open = true">Open</UiButton>
      <UiDialog v-model="open" :title="title" :close="close" @closed="onClosed">
        <p>The page waits behind the window. On a phone the window takes the whole screen.</p>
        <UiButton class="self-start" @click="open = false">Done</UiButton>
      </UiDialog>`
  })
} satisfies Meta<typeof UiDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
