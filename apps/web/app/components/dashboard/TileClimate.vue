<script setup lang="ts">
import { ARCHIVE_FROM, type SavedPlace, canShow } from '@weatherhub/shared'
import { useClimateArchive } from '~/composables/useClimateArchive'
import { changeOf, trendLine } from '~/utils/climate-archive'
import { linePath, rangeOf } from '~/utils/dashboard'

// How much warmer the last ten years were than 1961–1990; in the wide tile
// the trend since 1940 with a small picture of it. Only the cities of the
// map have an archive.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()

const archived = computed(() => canShow('climate', place))
const { archive, status, failure, retry } = useClimateArchive(
  () => (archived.value ? place.id : null),
  { refresh: true }
)
const ready = computed(() => (archive.value?.status === 'ready' ? archive.value : null))
const none = computed(() => {
  if (!archived.value) return t('dashboard.none.climate')
  const now = archive.value
  return now?.status === 'pending'
    ? t('climate.archive.pending', { years: now.years, of: now.of })
    : null
})

const TONE = { warmer: 'text-warm', cooler: 'text-accent', same: 'text-muted' } as const
const change = computed(() => {
  if (!ready.value) return null
  const { kind, value } = changeOf(ready.value)
  const { recent, reference } = ready.value.trend
  const years = {
    recentFrom: recent.from,
    recentTo: recent.to,
    from: reference.from,
    to: reference.to
  }
  return {
    tone: TONE[kind],
    value: f.temperatureDelta(value),
    years: t('dashboard.climate.years', years),
    sentence: t(`climate.archive.change.${kind}`, {
      ...years,
      value: f.temperatureDifference(value)
    })
  }
})
const lines = computed(() => {
  if (!ready.value) return null
  const means = ready.value.years.map(({ mean }) => mean)
  const trend = trendLine(ready.value.years, ready.value.trend.perDecade)
  const range = rangeOf([...means, ...trend])!
  return { means: linePath(means, range), trend: linePath(trend, range) }
})
</script>

<template>
  <TileState :status="status" :failure="failure" :none="none" @retry="retry()">
    <template #loading>
      <UiSkeleton class="h-10 w-28" />
      <UiSkeleton class="h-10 w-full" />
      <UiSkeleton v-if="wide" class="h-26 w-full" />
    </template>
    <template v-if="ready && change && lines">
      <div>
        <p class="sr-only">{{ change.sentence }}</p>
        <p
          aria-hidden="true"
          class="font-display text-title leading-tight font-bold"
          :class="change.tone"
        >
          {{ change.value }}
        </p>
        <p aria-hidden="true" class="text-sm text-muted">{{ change.years }}</p>
      </div>
      <template v-if="wide">
        <p>
          {{
            t('climate.archive.perDecade', {
              from: ARCHIVE_FROM,
              value: f.temperatureTrend(ready.trend.perDecade)
            })
          }}
        </p>
        <!-- For the eye only: the climate page has the chart and the table. -->
        <div aria-hidden="true" class="flex flex-col gap-1 text-caption text-muted">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            fill="none"
            class="h-20 w-full overflow-visible"
          >
            <path
              :d="lines.means"
              stroke-width="1.5"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
              class="stroke-muted"
            />
            <path
              :d="lines.trend"
              stroke-width="2.5"
              stroke-dasharray="6 4"
              vector-effect="non-scaling-stroke"
              class="stroke-warm"
            />
          </svg>
          <div class="flex justify-between">
            <span>{{ ready.period.from }}</span>
            <span>{{ ready.period.to }}</span>
          </div>
        </div>
      </template>
    </template>
  </TileState>
</template>
