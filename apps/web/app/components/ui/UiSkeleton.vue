<script setup lang="ts">
// A placeholder shape while data loads. Hidden from screen readers: the
// loading state is announced by the region that waits for the data.
// Sized with utilities where it is used, but never wider than its place: for a
// line of text, h-lh (one line of the text it stands in for, with that text's
// size class when the placeholder sits beside the text rather than inside it),
// so it follows the type tokens; for other shapes, Tailwind's scale (h-72,
// size-16). `round`
// makes a circle (an icon's place): a passed rounded-full would lose to
// rounded-md, which comes later in Tailwind's stylesheet.
const { round = false } = defineProps<{ round?: boolean }>()
</script>

<template>
  <span
    aria-hidden="true"
    class="block max-w-full animate-pulse bg-skeleton"
    :class="round ? 'rounded-full' : 'rounded-md'"
  />
</template>
