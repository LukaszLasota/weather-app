<script setup lang="ts">
import type { Rating } from '~/utils/planner'

// How good an hour is, as a bar: tall and full, half and outlined, or a thin
// line, so the shape says it without the colour. `mark`: a small one that
// stands beside the word. Decorative: the words are always there too.
const { rating, mark = false } = defineProps<{ rating: Rating | null; mark?: boolean }>()

const LOOK: Record<Rating, { fill: string; bar: string; mark: string }> = {
  good: { fill: 'bg-accent', bar: 'h-full', mark: 'h-3.5' },
  fair: {
    fill: 'border-2 border-accent bg-accent-soft',
    bar: 'h-1/2',
    mark: 'h-2.25'
  },
  poor: { fill: 'bg-input-border', bar: 'h-0.75', mark: 'h-0.75' }
}
const look = computed(() => (rating ? LOOK[rating] : null))
</script>

<template>
  <span
    aria-hidden="true"
    class="block"
    :class="[
      look?.fill,
      mark ? 'w-2.5 shrink-0 rounded-t-xs' : 'rounded-t-sm border-b-0',
      mark ? look?.mark : look?.bar
    ]"
  />
</template>
