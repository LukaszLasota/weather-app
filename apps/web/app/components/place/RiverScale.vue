<script setup lang="ts">
import type { Gauge, GaugeReading } from '@weatherhub/shared'
import { riverScale } from '~/utils/rivers'

// The level against the gauge's two marks, as a bar. For the eye only: the
// card gives the same numbers in words.
const { gauge, reading } = defineProps<{ gauge: Gauge; reading: GaugeReading }>()

const FILL = {
  normal: 'bg-accent',
  warning: 'bg-severe-border',
  alarm: 'bg-error-text'
} as const
const scale = computed(() => riverScale(gauge, reading.level))
</script>

<template>
  <div aria-hidden="true" class="relative h-3 rounded-full bg-track">
    <div
      class="h-full rounded-full"
      :class="FILL[reading.state]"
      :style="{ width: `${scale.level}%` }"
    />
    <span
      v-for="mark in [scale.warning, scale.alarm]"
      :key="mark"
      class="absolute -inset-y-1 w-0.5 bg-text"
      :style="{ left: `${mark}%` }"
    />
  </div>
</template>
