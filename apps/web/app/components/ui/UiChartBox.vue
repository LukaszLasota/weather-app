<script setup lang="ts">
// The place of a chart, with a height given where it is used, so nothing moves
// when the chart comes. The charts' code is big (over 150 kB), so it is loaded
// when the visitor gets near the chart, not with the page.
const { description } = defineProps<{
  /** What the chart says, for screen readers; null while there is no data for it. */
  description: string | null
}>()
const box = useTemplateRef('box')
const near = useNear(box)
/** Until the chart is there to say it itself. */
const label = computed(() => (near.value ? null : description))
</script>

<template>
  <!-- Empty, it looks like a placeholder: Vue leaves only a comment in it
       while the chart's code is on its way. -->
  <div
    ref="box"
    :role="label ? 'img' : undefined"
    :aria-label="label ?? undefined"
    class="empty:animate-pulse empty:rounded-md empty:bg-skeleton"
  >
    <slot v-if="near && description !== null" />
  </div>
</template>
