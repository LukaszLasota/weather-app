<script setup lang="ts">
const { variant = 'secondary', type = 'button' } = defineProps<{
  variant?: 'primary' | 'secondary'
  type?: 'button' | 'submit'
}>()
</script>

<template>
  <button
    :type="type"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
    :class="
      variant === 'primary'
        ? 'bg-accent text-on-accent'
        : 'border border-border bg-surface text-text hover:bg-accent-soft'
    "
  >
    <slot />
  </button>
</template>
