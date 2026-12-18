<script setup lang="ts">
// An error interrupts (role="alert"); info and warnings wait their turn (role="status").
const { tone = 'info' } = defineProps<{ tone?: 'info' | 'warning' | 'error' }>()

const toneClass = computed(
  () =>
    ({
      info: 'border-info-border bg-info-bg text-text',
      warning: 'border-warning-border bg-warning-bg text-warning-text',
      error: 'border-error-border bg-error-bg text-error-text'
    })[tone]
)
</script>

<template>
  <div
    :role="tone === 'error' ? 'alert' : 'status'"
    class="rounded-lg border px-4 py-3"
    :class="toneClass"
  >
    <p v-if="$slots.title" class="font-semibold"><slot name="title" /></p>
    <slot />
  </div>
</template>
