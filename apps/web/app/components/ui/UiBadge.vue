<script setup lang="ts">
const { tone = 'neutral' } = defineProps<{
  /** `none`: the colours of what it stands for come as a class. */
  tone?: 'neutral' | 'accent' | 'warm' | 'none'
}>()

const toneClass = computed(
  () =>
    ({
      neutral: 'border border-border text-muted',
      accent: 'bg-accent-soft text-accent',
      warm: 'bg-warm-soft text-warm',
      none: 'border'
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
