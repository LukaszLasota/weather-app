<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useAir } from '~/composables/useAir'
import { useForecast } from '~/composables/useForecast'
import { usePlannerDays } from '~/composables/usePlannerDays'
import { usePlannerText } from '~/composables/usePlannerText'
import { useTimed } from '~/composables/useTicks'
import { ACTIVITIES, smogKnown } from '~/utils/planner'

// The best hours of today, from 18:00 on of tomorrow: for the first three
// activities, or for all of them in the wide tile.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const text = usePlannerText()
const { forecast, status, stale, failure, retry } = useForecast(() => place, { refresh: true })
const { air, status: airStatus } = useAir(() => place)

const { days, next: day } = usePlannerDays(
  () => forecast.value,
  () => air.value,
  () => airStatus.value
)
const activities = computed(() => (wide ? ACTIVITIES : ACTIVITIES.slice(0, 3)))
const date = computed(
  () => day.value && `${text.dayWithin(day.value)}, ${f.day(day.value.date, 'medium')}`
)
const noSmog = computed(() => day.value !== null && smogKnown(day.value) === 'none')
const time = useTimed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.forecastFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)
</script>

<template>
  <TileState
    :status="status === 'ready' && !days ? 'loading' : status"
    :failure="failure"
    :none="days && !day ? t('planner.over') : null"
    :again="t(days && !day ? 'planner.getNewer' : 'planner.retry')"
    :old="stale ? time : null"
    @retry="retry()"
  >
    <template #loading>
      <UiSkeleton class="h-lh w-36 text-caption" />
      <div class="grid grid-planner-best gap-x-8">
        <div v-for="activity in activities" :key="activity" class="flex h-9 items-center">
          <UiSkeleton class="h-6 w-full" />
        </div>
      </div>
    </template>
    <template v-if="day">
      <p class="text-caption text-muted first-letter:uppercase">{{ date }}</p>
      <PlannerBest :day="day" :activities="activities" compact />
      <p v-if="noSmog" class="text-caption text-muted">{{ t('planner.smog.none') }}</p>
    </template>
  </TileState>
</template>
