<script setup lang="ts">
import type { Activity } from '~/utils/planner'

// Decorative: the activity is always written out next to the icon.
const { activity, size = 22 } = defineProps<{ activity: Activity; size?: number }>()

const PATHS: Record<Activity, string> = {
  run: 'M16.5 4.2a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0ZM5.5 11.5 8 8.2l4.6-.4 2.6 3.7h3.8M12.6 7.8l-2 5.7 3.9 2.8-.8 5.2M10.6 13.5l-1.8 3.7H4',
  bike: 'M9 16.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0ZM22.2 16.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0ZM5.4 16.5 8.8 9h6.6l3.2 7.5M8.8 9l3.2 7.5H5.4M12 16.5 15.4 9l-1-3h2.8M7.2 6.3h3.2',
  walk: 'M7.6 3c1.9 0 3 1.9 3 4.2 0 1.9-.8 3-1 5l-3.8.5C5.3 10.7 4.4 9.4 4.4 7.4 4.4 5 5.7 3 7.6 3ZM5.9 15.5l3.7-.5.1 1.3a1.9 1.9 0 0 1-3.7.4ZM16.4 6.5c-1.9 0-3 1.9-3 4.2 0 1.9.8 3 1 5l3.8.5c.5-2 1.4-3.3 1.4-5.3 0-2.4-1.3-4.4-3.2-4.4ZM18.1 19l-3.7-.5-.1 1.3a1.9 1.9 0 0 0 3.7.4Z',
  laundry: 'M8.5 3.5 2.8 6.5l1.9 4.2 2.3-.9v10.7h10V9.8l2.3.9 1.9-4.2-5.7-3a3.5 3.5 0 0 1-7 0Z',
  grill:
    'M3.8 10h16.4a8.2 7.2 0 0 1-16.4 0ZM8.6 16.6 6.5 21.5M15.4 16.6l2.1 4.9M9.5 7c-1.2-1.4 1.2-2.4 0-4M14.5 7c-1.2-1.4 1.2-2.4 0-4'
}
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    class="shrink-0"
  >
    <path
      :d="PATHS[activity]"
      class="stroke-accent"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
