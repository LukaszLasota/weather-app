<script setup lang="ts">
import type { ForecastHour } from '@weatherhub/shared'
import { linePath, rangeOf } from '~/utils/dashboard'

// Two days of temperature (the line) and precipitation (the bars), small.
// For the eye only: the sentence above it says the same, and the place's
// page has the numbers. The words are outside the picture, which stretches.
const { hours } = defineProps<{ hours: ForecastHour[] }>()
const { t } = useI18n()
const f = useFormat()

/** Light rain should look light: the tallest bar is for this much (mm) or more. */
const FULL_BAR_MM = 2
/** How much of the height the bars may take: the line goes above them. */
const BARS = 40

const temperatures = computed(() => hours.map(({ temperature }) => temperature))
const range = computed(() => rangeOf(temperatures.value) ?? { min: 0, max: 0 })
const line = computed(() => linePath(temperatures.value, range.value))
const bars = computed(() => {
  const most = Math.max(FULL_BAR_MM, ...hours.map(({ precipitation }) => precipitation ?? 0))
  const width = 100 / hours.length
  return hours.flatMap(({ time, precipitation }, i) =>
    precipitation
      ? [{ time, x: (i + 0.15) * width, width: width * 0.7, height: (precipitation / most) * BARS }]
      : []
  )
})
const midnights = computed(() =>
  hours.flatMap(({ time }, i) =>
    i > 0 && time.endsWith('T00:00') ? [{ time, at: (i / hours.length) * 100 }] : []
  )
)
/** From now to midnight, then day by day: each as wide as its part of the chart. */
const days = computed(() => {
  const starts = [
    { at: 0, name: t('place.hourly.now') },
    ...midnights.value.map(({ time, at }) => ({ at, name: f.day(time, 'short') }))
  ]
  return starts.map(({ at, name }, i) => ({ name, width: (starts[i + 1]?.at ?? 100) - at }))
})
const levels = computed(() => {
  const { min, max } = range.value
  return [max, (min + max) / 2, min].map((value) => f.degrees(value))
})
</script>

<template>
  <div aria-hidden="true" class="flex flex-col gap-1 text-caption text-muted">
    <div class="flex gap-2">
      <div class="flex h-24 flex-col justify-between text-right leading-none">
        <span v-for="(level, i) in levels" :key="i">{{ level }}</span>
      </div>
      <div class="relative h-24 grow border-y border-border">
        <span class="absolute inset-x-0 top-1/2 border-t border-border" />
        <span
          v-for="midnight in midnights"
          :key="midnight.time"
          class="absolute inset-y-0 border-l border-dashed border-muted"
          :style="{ left: `${midnight.at}%` }"
        />
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          class="absolute inset-0 size-full overflow-visible"
        >
          <rect
            v-for="bar in bars"
            :key="bar.time"
            :x="bar.x"
            :y="100 - bar.height"
            :width="bar.width"
            :height="bar.height"
            class="fill-accent"
          />
          <path
            :d="line"
            fill="none"
            stroke-width="2.5"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
            class="stroke-warm"
          />
        </svg>
      </div>
    </div>
    <div class="flex gap-2">
      <!-- As wide as the numbers above, so the days stand under their lines. -->
      <div class="invisible flex h-0 flex-col">
        <span v-for="(level, i) in levels" :key="i">{{ level }}</span>
      </div>
      <div class="flex h-lh grow overflow-hidden whitespace-nowrap">
        <!-- A name with no room beside its line goes to the next one, out of sight. -->
        <span
          v-for="day in days"
          :key="day.name"
          class="flex shrink-0 flex-wrap"
          :style="{ width: `${day.width}%` }"
        >
          <span class="h-lh w-px" /><span>{{ day.name }}</span>
        </span>
      </div>
    </div>
    <div class="flex flex-wrap gap-x-4">
      <span class="flex items-center gap-1.5">
        <span class="h-0.5 w-4 rounded-full bg-warm" />{{ t('place.hourly.temperature') }}
      </span>
      <span class="flex items-center gap-1.5">
        <span class="h-3 w-1.5 bg-accent" />{{ t('place.hourly.precipitation') }}
      </span>
    </div>
  </div>
</template>
