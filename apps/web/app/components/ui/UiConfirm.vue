<script setup lang="ts">
import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
  AlertDialogTrigger
} from 'reka-ui'

// Asks before something that cannot be undone. The button that opens it is
// the `trigger` slot; what will happen is the default slot. Focus starts on
// "cancel" and goes back to the button.
defineProps<{ title: string; confirm: string; cancel: string }>()
const emit = defineEmits<{ confirm: [] }>()
</script>

<template>
  <AlertDialogRoot>
    <AlertDialogTrigger as-child><slot name="trigger" /></AlertDialogTrigger>
    <AlertDialogPortal>
      <AlertDialogOverlay class="fixed inset-0 z-40 bg-black/50" />
      <AlertDialogContent
        class="fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] max-w-form -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-surface p-5 text-text shadow-popover"
      >
        <AlertDialogTitle class="font-display text-xl font-bold">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription as="div" class="flex flex-col gap-2"
          ><slot
        /></AlertDialogDescription>
        <div class="flex flex-wrap justify-end gap-3">
          <AlertDialogCancel as-child
            ><UiButton>{{ cancel }}</UiButton></AlertDialogCancel
          >
          <AlertDialogAction as-child @click="emit('confirm')"
            ><UiButton variant="danger">{{ confirm }}</UiButton></AlertDialogAction
          >
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
