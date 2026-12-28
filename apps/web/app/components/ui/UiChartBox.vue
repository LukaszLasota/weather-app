<script setup lang="ts">
// The place of a chart, with a height given where it is used, so nothing moves
// when the chart comes. The charts' code is big (over 150 kB), so it is loaded
// when the visitor gets near the chart, not with the page.
const { description } = defineProps<{
  /** What the chart shows, for screen readers; null while there is no data for it. */
  description: string | null
}>()
const box = useTemplateRef('box')
const near = useNear(box)
const missing = useMissingPart(box)
const { t } = useI18n()
</script>

<template>
  <!-- The numbers are in the table by the chart. -->
  <p v-if="missing" class="rounded-md bg-track px-3 py-2.5 text-sm">{{ t('offline.noChart') }}</p>
  <!-- Empty, it looks like a placeholder (and is not printed): Vue leaves only
       a comment in it while the chart's code is on its way. -->
  <div
    v-else
    ref="box"
    :role="description === null ? undefined : 'img'"
    :aria-label="description ?? undefined"
    class="empty:animate-pulse empty:rounded-md empty:bg-skeleton print:empty:hidden"
  >
    <slot v-if="near && description !== null" />
  </div>
</template>
