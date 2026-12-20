<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import { pastOf, pastTotals, standoutDay, todayOf, weekOf } from '~/utils/climate'

// The page in a few sentences: how the last 30 days compared with the
// normal, their coldest night and precipitation, and the day of the coming
// week that stands out (outside 9 years in 10), if any.
const { climate } = defineProps<{ climate: ClimateResponse }>()
const { t } = useI18n()
const f = useFormat()

/** A mean difference smaller than this reads as "close to the normal" (°C). */
const CLOSE = 0.5

const text = computed(() => {
  const totals = pastTotals(pastOf(climate))
  const parts: string[] = []
  const mean = totals.meanAnomaly
  if (mean !== null) {
    if (Math.abs(mean) < CLOSE) parts.push(t('climate.summary.normal'))
    else {
      const key = mean > 0 ? 'warmer' : 'cooler'
      parts.push(t(`climate.summary.${key}`, { value: f.temperatureDifference(mean) }))
    }
  }
  if (totals.coldest) {
    parts.push(
      t('climate.summary.coldest', {
        value: f.temperature(totals.coldest.value),
        date: f.day(totals.coldest.date, 'long')
      })
    )
  }
  if (totals.days > 0) {
    parts.push(
      t('climate.summary.rain', {
        value: f.precipitation(totals.precipitation),
        normal: f.precipitation(totals.precipitationNormal)
      })
    )
  }
  const standout = standoutDay(weekOf(climate))
  if (standout) {
    const isToday = standout.day.date === todayOf(climate)?.date
    parts.push(
      t('climate.summary.standout', {
        day: isToday ? t('climate.day.today') : f.day(standout.day.date, 'long'),
        value: f.temperature(standout.value),
        verdict: t(`climate.verdict.${standout.verdict}`)
      })
    )
  } else if (totals.days > 0) parts.push(t('climate.summary.noStandout'))
  return parts.join(' ')
})
</script>

<template>
  <p class="max-w-4xl text-base sm:text-lg">{{ text }}</p>
</template>
