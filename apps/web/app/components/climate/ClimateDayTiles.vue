<script setup lang="ts">
import type { ClimateDay } from '@weatherhub/shared'
import { reading, verdictTone } from '~/utils/climate'

// Days side by side: the high of each and how far it is from its normal.
// A day without either is left out.
const { days, today = null } = defineProps<{
  days: ClimateDay[]
  /** The place's date, to say "today". */
  today?: string | null
}>()
const { t } = useI18n()
const f = useFormat()

const TONE = { warm: 'text-warm', cool: 'text-accent', neutral: 'text-muted' } as const

const tiles = computed(() =>
  days.flatMap((day) => {
    const r = reading(day, 'max')
    if (!r) return []
    const isToday = day.date === today
    return [
      {
        date: day.date,
        name: isToday ? t('climate.day.today') : f.day(day.date, 'short'),
        value: f.degrees(r.value),
        difference: f.temperatureDelta(r.value - r.normal.mean),
        short: t(`climate.verdictShort.${r.verdict}`),
        tone: TONE[verdictTone(r.verdict)],
        label: t('climate.day.label', {
          day: isToday ? t('climate.day.today') : f.day(day.date, 'long'),
          value: f.temperature(r.value),
          mean: f.temperature(r.normal.mean),
          verdict: t(`climate.verdict.${r.verdict}`)
        })
      }
    ]
  })
)
</script>

<template>
  <ul class="grid grid-day-tiles gap-2">
    <li
      v-for="day in tiles"
      :key="day.date"
      class="flex flex-col gap-0.5 rounded-lg border border-border px-2.5 py-2"
    >
      <!-- One sentence for screen readers instead of the tile's pieces. -->
      <span class="sr-only">{{ day.label }}</span>
      <span aria-hidden="true" class="text-caption text-muted">{{ day.name }}</span>
      <span aria-hidden="true" class="font-bold">{{ day.value }}</span>
      <span aria-hidden="true" class="flex flex-col text-caption font-semibold" :class="day.tone">
        <span class="whitespace-nowrap">{{ day.difference }}</span>
        <span class="whitespace-nowrap">{{ day.short }}</span>
      </span>
    </li>
  </ul>
</template>
