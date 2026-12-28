<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useClimate } from '~/composables/useClimate'
import { useTimed } from '~/composables/useTicks'
import { reading, verdictTone } from '~/utils/climate'
import { placeNow } from '~/utils/local-time'

// Today's high against the 1991–2020 normal; in the wide tile the next days
// too. The normals of a place no one has asked about take a few minutes.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const { climate, status, stale, failure, stalled, retry } = useClimate(() => place, {
  refresh: true
})

const TONE = { warm: 'text-warm', cool: 'text-accent', neutral: 'text-muted' } as const
const NEXT_DAYS = 6

/** By the date, not by its place in the list: past midnight the answer may be from the day before. */
const days = useTimed((now) => {
  if (!climate.value) return []
  const today = placeNow(climate.value.location.utcOffsetSeconds, now).slice(0, 10)
  return climate.value.days.filter(({ date }) => date >= today)
})
const today = computed(() => {
  const day = days.value[0]
  const r = day && reading(day, 'max')
  return r && { ...r, tone: TONE[verdictTone(r.verdict)] }
})
const time = useTimed(() =>
  climate.value
    ? f.placeMoment(climate.value.meta.recentFetchedAt, climate.value.location.utcOffsetSeconds)
    : null
)
const normals = computed(() => climate.value?.normals ?? null)
/** Without normals: why, and whether the person can do something about it. */
const none = computed(() => {
  const now = normals.value
  if (!now) return null
  if (now.status === 'preparing')
    return stalled.value ? t('climate.state.slow') : t('climate.state.preparing')
  if (now.status === 'unavailable') {
    // On the person's own clock: it is when they can look again.
    const at = new Intl.DateTimeFormat(f.tag.value, { hour: '2-digit', minute: '2-digit' })
    return `${t('climate.state.unavailableTitle', { time: at.format(new Date(now.retryAt)) })}.`
  }
  return today.value ? null : t('climate.card.noToday')
})
const capitalised = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)
</script>

<template>
  <TileState
    :status="status"
    :failure="failure"
    :none="none"
    :again="stalled ? t('climate.state.checkAgain') : null"
    :old="stale ? time : null"
    @retry="retry()"
  >
    <template #loading>
      <UiSkeleton class="h-15 w-40" />
      <UiSkeleton class="h-10 w-full" />
      <UiSkeleton class="h-lh w-full text-sm" />
      <UiSkeleton v-if="wide" class="h-26 w-full" />
    </template>
    <template v-if="today && normals?.status === 'ready'">
      <div>
        <p class="font-display text-title leading-tight font-bold">
          {{ f.temperature(today.value) }}
        </p>
        <p class="flex flex-wrap items-center gap-x-2 font-semibold" :class="today.tone">
          {{ capitalised(t(`climate.verdict.${today.verdict}`)) }}
          <UiBadge v-if="normals.source === 'power'" tone="warm">
            {{ t('climate.state.standIn') }}
          </UiBadge>
        </p>
      </div>
      <ClimateBand small :value="today.value" :normal="today.normal" />
      <p class="text-sm text-muted">
        {{
          t('dashboard.normal.usually', {
            value: f.temperature(today.value),
            mean: f.temperature(today.normal.mean)
          })
        }}
      </p>
      <ClimateDayTiles
        v-if="wide"
        :days="days.slice(1, 1 + NEXT_DAYS)"
        class="@day-cells:grid-cols-6"
      />
    </template>
  </TileState>
</template>
