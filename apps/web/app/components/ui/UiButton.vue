<script setup lang="ts">
const { variant = 'secondary', type = 'button' } = defineProps<{
  /** `danger`: for what cannot be undone. */
  variant?: 'primary' | 'secondary' | 'danger'
  type?: 'button' | 'submit'
}>()
</script>

<template>
  <button
    :type="type"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-progress aria-disabled:opacity-60"
    :class="
      {
        primary: 'bg-accent text-on-accent',
        secondary: 'border border-border bg-surface text-text hover:bg-accent-soft',
        danger: 'border border-error-border bg-error-bg text-error-text'
      }[variant]
    "
  >
    <slot />
  </button>
</template>
