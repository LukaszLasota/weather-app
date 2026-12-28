<script setup lang="ts">
import type { ApiFailure } from '~/utils/api'
import { failureText } from '~/utils/failure-text'

// The inside of every tile: its data (the default slot), or why there are
// none yet. Each tile loads on its own, so one failure stays in its tile.
const {
  status,
  failure = null,
  message = null,
  none = null,
  again = null,
  old = null
} = defineProps<{
  status: 'off' | 'loading' | 'ready' | 'error'
  failure?: ApiFailure | null
  /** What failed, where there is more to say than `failure` does. */
  message?: string | null
  /** Why there is nothing to show here, though nothing failed. */
  none?: string | null
  /** The words of a button to ask again, beside `none`. */
  again?: string | null
  /** The time of the data, when newer ones could not be had. */
  old?: string | null
}>()
const emit = defineEmits<{
  retry: []
  /** The tile has what it asked for: other questions about the place may go. */
  settled: []
}>()
const { t } = useI18n()
const box = useTemplateRef<HTMLElement>('box')

const state = computed(() => (none !== null ? 'none' : status === 'off' ? 'loading' : status))
watch(
  state,
  (now) => {
    if (now === 'ready' || now === 'none') emit('settled')
  },
  { immediate: true }
)

function onRetry(event: MouseEvent) {
  // Not every browser gives the focus to a button that is clicked.
  ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
  emit('retry')
}
// A button goes away with its message, also when the data come by themselves:
// focus stays in the tile. Before the change, while it is still on the button.
watch([state, () => again], () => {
  if (box.value?.contains(document.activeElement)) box.value.focus({ preventScroll: true })
})
</script>

<template>
  <div
    ref="box"
    tabindex="-1"
    :aria-busy="state === 'loading'"
    class="flex grow flex-col gap-2.5 focus:outline-none"
  >
    <template v-if="state === 'none'">
      <p class="text-sm">{{ none }}</p>
      <UiButton v-if="again" class="self-start" @click="onRetry">{{ again }}</UiButton>
    </template>
    <template v-else-if="state === 'loading'">
      <p class="sr-only">{{ t('dashboard.loading') }}</p>
      <slot name="loading">
        <UiSkeleton class="h-10 w-28" />
        <UiSkeleton class="h-10 w-full text-sm" />
      </slot>
    </template>
    <template v-else-if="state === 'error'">
      <p class="text-sm">{{ message ?? failureText(failure, t) }}</p>
      <UiButton class="self-start" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
    </template>
    <template v-else>
      <slot />
      <p v-if="old" class="mt-auto text-caption text-muted">
        {{ t('dashboard.old', { time: old }) }}
      </p>
    </template>
  </div>
</template>
