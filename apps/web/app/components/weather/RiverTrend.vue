<script setup lang="ts">
import type { GaugeReading } from '@weatherhub/shared'
import { riverTrend } from '~/utils/rivers'

// Which way the water went in a day; nothing when that is not known.
const { reading } = defineProps<{ reading: GaugeReading }>()
const { t } = useI18n()
const f = useFormat()

const ARROW = {
  rising: 'M6 18 18 6M8 6h10v10',
  falling: 'M6 6l12 12M18 8v10H8',
  steady: 'M4 12h16m-6-6 6 6-6 6'
} as const

const trend = computed(() => {
  const way = riverTrend(reading)
  if (!way) return null
  const change = reading.change24h
  return {
    way,
    text: t(`river.${way}`, {
      change: way === 'steady' ? f.levelChange(change) : f.level(Math.abs(change!))
    })
  }
})
</script>

<template>
  <p v-if="trend" class="flex items-start gap-2 text-sm">
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      class="mt-0.5 shrink-0"
    >
      <path
        :d="ARROW[trend.way]"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    {{ trend.text }}
  </p>
</template>
