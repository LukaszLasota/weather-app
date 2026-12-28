<script setup lang="ts">
import type { GaugeReading } from '@weatherhub/shared'

// Whether the water has reached one of the gauge's levels, in a word.
const { state } = defineProps<{ state: GaugeReading['state'] }>()
const { t } = useI18n()

const STATE_CLASS = {
  normal: 'border-border text-muted',
  warning: 'border-severe-border bg-severe-bg text-severe-text',
  alarm: 'border-error-border bg-error-bg text-error-text'
} as const
</script>

<template>
  <span
    class="rounded-full border px-2.5 py-0.5 text-sm font-semibold"
    :class="STATE_CLASS[state]"
    >{{ t(`river.state.${state}`) }}</span
  >
</template>
