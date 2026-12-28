<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle
} from 'reka-ui'

// A window over the page, which waits behind it. On a phone it takes the
// whole screen. Escape, the cross and a press beside it close it. Where the
// focus goes then is up to whoever opened it: `closed` says when.
const open = defineModel<boolean>({ required: true })
defineProps<{ title: string; close: string }>()
const emit = defineEmits<{ closed: [] }>()

function onClosed(event: Event) {
  event.preventDefault()
  emit('closed')
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-black/50" />
      <DialogContent
        :aria-describedby="undefined"
        class="fixed inset-0 z-50 flex flex-col gap-5 overflow-y-auto bg-surface p-5 text-text sm:inset-x-6 sm:top-1/2 sm:bottom-auto sm:mx-auto sm:max-h-dialog sm:max-w-dialog sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:border-border sm:p-6 sm:shadow-popover"
        @close-auto-focus="onClosed"
      >
        <div class="flex items-center justify-between gap-3">
          <DialogTitle class="font-display text-section font-bold">{{ title }}</DialogTitle>
          <DialogClose as-child>
            <UiIconButton :label="close">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6 6 18"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </UiIconButton>
          </DialogClose>
        </div>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
