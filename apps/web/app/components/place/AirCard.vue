<script setup lang="ts">
import type { AirResponse } from '@weatherhub/shared'
import type { DataStatus } from '~/composables/useApiData'
import { BAND_CLASS, POLISH_INDEX, airBand } from '~/utils/air'

// The air at the place: the CAMS model for this hour, and next to it what
// the nearest GIOŚ station measured. Two indexes with scales of their own,
// so each is named.
const {
  air,
  status,
  stale = false,
  utcOffsetSeconds = undefined
} = defineProps<{
  air: AirResponse | null
  status: DataStatus
  /** There may be newer data that could not be had. */
  stale?: boolean
  /** The place's offset, for the hour of the model; without it the hour is left out. */
  utcOffsetSeconds?: number
}>()
const { t, locale } = useI18n()
const f = useFormat()
const titleId = useId()

const model = computed(() => air?.model ?? null)
const station = computed(() => air?.station ?? null)
const band = computed(() => {
  const index = model.value?.europeanAqi
  return typeof index === 'number' ? airBand(index) : null
})
const hour = computed(() =>
  model.value && utcOffsetSeconds !== undefined
    ? f.placeMoment(model.value.time, utcOffsetSeconds)
    : null
)
const pollutants = computed(
  () =>
    model.value &&
    ([
      ['pm25', model.value.pm25],
      ['pm10', model.value.pm10],
      ['no2', model.value.no2],
      ['o3', model.value.o3]
    ] as const)
)
const measured = computed(() => {
  const reading = station.value?.reading
  if (!reading) return null
  return { ...POLISH_INDEX[reading.index]!, time: f.polishMoment(reading.measuredAt) }
})
</script>

<template>
  <section
    v-if="status !== 'off'"
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('air.title') }}</h2>
    <div v-if="status === 'loading'" aria-busy="true" class="flex flex-col gap-3">
      <UiSkeleton class="h-8 w-48" />
      <UiSkeleton class="h-23 w-full" />
      <UiSkeleton class="h-lh w-48 text-sm" />
      <!-- The station: on the Polish page, where most places are in Poland. -->
      <UiSkeleton v-if="locale === 'pl'" class="h-32 w-full" />
      <UiSkeleton class="h-15 w-full" />
    </div>
    <p v-else-if="status === 'error'" class="text-sm">{{ t('air.failed') }}</p>
    <template v-else>
      <template v-if="model">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            v-if="band"
            class="rounded-full border px-3 py-0.5 font-semibold"
            :class="BAND_CLASS[band]"
            >{{ t(`air.european.${band}`) }}</span
          >
          <span class="text-sm text-muted">
            {{ t('air.index', { value: f.whole(model.europeanAqi) }) }}
          </span>
        </p>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-2">
          <div v-for="[key, value] in pollutants" :key="key" class="flex flex-col justify-between">
            <dt class="text-caption text-muted">{{ t(`air.pollutant.${key}`) }}</dt>
            <dd class="font-semibold">{{ f.concentration(value) }}</dd>
          </div>
        </dl>
        <p class="text-sm text-muted">
          {{ hour ? t('air.modelAt', { time: hour }) : t('air.model') }}
        </p>
      </template>
      <p v-else class="text-sm">{{ t('air.noModel') }}</p>
      <div v-if="station && measured" class="flex flex-col gap-1.5 border-t border-border pt-3">
        <h3 class="text-sm font-semibold">{{ t('air.station.title') }}</h3>
        <p>
          <span
            class="inline-block rounded-full border px-2.5 py-0.5 text-sm font-semibold"
            :class="measured.color"
            >{{ t(`air.polish.${measured.word}`) }}</span
          >
        </p>
        <p class="text-sm">
          <span lang="pl">{{ station.name }}</span>,
          {{ t('air.station.away', { distance: f.distance(station.distanceKm) }) }}
        </p>
        <p class="text-sm text-muted">{{ t('air.station.measured', { time: measured.time }) }}</p>
      </div>
      <p v-if="stale" class="text-sm">{{ t('air.stale') }}</p>
      <p class="text-sm text-muted">{{ t(measured ? 'air.creditBoth' : 'air.credit') }}</p>
    </template>
  </section>
</template>
