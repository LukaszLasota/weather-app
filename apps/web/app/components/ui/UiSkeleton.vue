<script setup lang="ts">
// A placeholder shape while data loads. Hidden from screen readers: the
// loading state is announced by the region that waits for the data.
const { width = '100%', height = '1rem' } = defineProps<{ width?: string; height?: string }>()
</script>

<template>
  <span
    aria-hidden="true"
    class="block animate-pulse rounded-md bg-skeleton"
    :style="{ width, height }"
  />
</template>
