<script setup lang="ts">
// An icon-only button: `label` names it for screen readers (aria-label).
// `pressed` makes it a toggle (aria-pressed); leave it out for a plain action.
const { label, pressed = undefined } = defineProps<{ label: string; pressed?: boolean }>()
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :aria-pressed="pressed"
    class="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface text-text hover:bg-accent-soft"
  >
    <slot />
  </button>
</template>
