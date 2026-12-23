<script setup lang="ts">
// What was picked on the map: its name, and what is known of it in the slot.
// The page moves focus here with `show()`; Escape and the button ask it to close.
const { heading, where = '' } = defineProps<{
  /** Empty while loading. */
  heading: string
  where?: string
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const titleId = useId()
const panel = useTemplateRef<HTMLElement>('panel')
const title = useTemplateRef<HTMLElement>('title')

function focus() {
  title.value?.focus({ preventScroll: true })
}
function show() {
  focus()
  panel.value?.scrollIntoView({ block: 'nearest' })
}
defineExpose({ show, focus })
</script>

<template>
  <section
    ref="panel"
    :aria-labelledby="titleId"
    class="flex scroll-mb-6 flex-col gap-3 rounded-2xl border border-border bg-surface px-5 py-4"
    @keydown.esc="emit('close')"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 grow flex-col gap-0.5">
        <h2
          :id="titleId"
          ref="title"
          tabindex="-1"
          class="font-display text-xl font-bold break-words"
        >
          <template v-if="heading">{{ heading }}</template>
          <template v-else>
            <span class="sr-only">{{ t('map.point.loading') }}</span>
            <UiSkeleton class="h-lh w-40 max-w-full" />
          </template>
        </h2>
        <p v-if="where" class="text-caption text-muted">{{ where }}</p>
      </div>
      <UiIconButton :label="t('map.point.close')" class="shrink-0" @click="emit('close')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </UiIconButton>
    </div>
    <slot />
  </section>
</template>
