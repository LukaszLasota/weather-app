<script setup lang="ts">
// Decorative: the level and the event are always written out next to it.
const { size = 20 } = defineProps<{ size?: number }>()
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
  >
    <path d="M12 4 2.5 20h19L12 4ZM12 10.5v4M12 17.3v.01" />
  </svg>
</template>
