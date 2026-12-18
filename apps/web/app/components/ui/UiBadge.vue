<script setup lang="ts">
const { tone = 'neutral' } = defineProps<{ tone?: 'neutral' | 'accent' | 'warm' }>()

const toneClass = computed(
  () =>
    ({
      neutral: 'border border-border text-muted',
      accent: 'bg-accent-soft text-accent',
      warm: 'bg-warm-soft text-warm'
    })[tone]
)
</script>

<template>
  <span
    class="inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold"
    :class="toneClass"
  >
    <slot />
  </span>
</template>
