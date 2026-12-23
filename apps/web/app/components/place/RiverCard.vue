<script setup lang="ts">
import type { NearestGauge } from '@weatherhub/shared'
import type { PointStatus } from '~/composables/usePointData'
import { riverTrend } from '~/utils/rivers'
import { polishOffsetSeconds } from '~/utils/warnings'

// The river gauge nearest to the place: its level against the warning and
// alarm levels, and which way it went in a day. IMGW's warnings about rivers
// go in the slot.
const {
  gauge,
  status,
  stale = false
} = defineProps<{
  gauge: NearestGauge | null
  status: PointStatus
  /** There may be a newer measurement that could not be had. */
  stale?: boolean
}>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const IMGW_RIVERS = 'https://hydro.imgw.pl/'

const STATE_CLASS = {
  normal: 'border-border text-muted',
  warning: 'border-severe-border bg-severe-bg text-severe-text',
  alarm: 'border-error-border bg-error-bg text-error-text'
} as const
const ARROW = {
  rising: 'M6 18 18 6M8 6h10v10',
  falling: 'M6 6l12 12M18 8v10H8',
  steady: 'M4 12h16m-6-6 6 6-6 6'
} as const

const reading = computed(() => gauge?.reading ?? null)
const trend = computed(() => {
  const way = reading.value && riverTrend(reading.value)
  if (!way) return null
  const change = reading.value!.change24h
  return {
    way,
    text: t(`river.${way}`, {
      change: way === 'steady' ? f.levelChange(change) : f.level(Math.abs(change!))
    })
  }
})
const measured = computed(() => {
  const at = reading.value?.measuredAt
  return at ? t('river.measured', { time: f.placeMoment(at, polishOffsetSeconds(at)) }) : ''
})
</script>

<template>
  <section
    v-if="status !== 'off'"
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('river.title') }}</h2>
    <div v-if="status === 'loading'" aria-busy="true" class="flex flex-col gap-3">
      <UiSkeleton class="h-lh w-40" />
      <UiSkeleton class="h-9 w-28" />
      <UiSkeleton class="h-3 w-full" />
      <UiSkeleton class="h-lh w-48 text-sm" />
    </div>
    <p v-else-if="status === 'error'" class="text-sm">{{ t('river.failed') }}</p>
    <p v-else-if="!gauge" class="text-sm text-muted">{{ t('river.none') }}</p>
    <template v-else>
      <p>
        <span class="block font-semibold">{{ gauge.river ?? gauge.name }}</span>
        <span class="text-sm text-muted">
          {{ t('river.gauge', { name: gauge.name, distance: f.distance(gauge.distanceKm) }) }}
        </span>
      </p>
      <template v-if="reading">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span class="font-display text-3xl leading-tight font-bold">{{
            f.level(reading.level)
          }}</span>
          <span
            class="rounded-full border px-2.5 py-0.5 text-sm font-semibold"
            :class="STATE_CLASS[reading.state]"
            >{{ t(`river.state.${reading.state}`) }}</span
          >
        </p>
        <RiverScale :gauge="gauge" :reading="reading" />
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
      <p v-else class="text-sm">{{ t('river.noReading') }}</p>
      <dl class="grid grid-cols-2 gap-x-4">
        <div>
          <dt class="text-caption text-muted">{{ t('river.warningLevel') }}</dt>
          <dd class="font-semibold">{{ f.level(gauge.warningLevel) }}</dd>
        </div>
        <div>
          <dt class="text-caption text-muted">{{ t('river.alarmLevel') }}</dt>
          <dd class="font-semibold">{{ f.level(gauge.alarmLevel) }}</dd>
        </div>
      </dl>
      <p class="text-sm text-muted">
        <template v-if="measured">{{ measured }}. </template>
        <template v-if="stale">{{ t('river.stale') }} </template>
        {{ t('river.note') }}
      </p>
    </template>
    <slot />
    <p class="text-sm text-muted">
      {{ t('river.credit') }}
      <a :href="IMGW_RIVERS" class="underline underline-offset-2">{{ t('river.link') }}</a>
    </p>
  </section>
</template>
