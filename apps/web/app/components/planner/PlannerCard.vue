<script setup lang="ts">
import type { AirResponse, ForecastResponse } from '@weatherhub/shared'
import type { DataStatus } from '~/composables/useApiData'
import { usePlannerDays } from '~/composables/usePlannerDays'
import { usePlannerText } from '~/composables/usePlannerText'
import { ACTIVITIES, smogKnown } from '~/utils/planner'

// The way from the forecast to the planner, and the only one on a phone: the
// best hours of today, from 18:00 on of tomorrow.
const { forecast, air, airStatus, to } = defineProps<{
  /** Null until it is here. */
  forecast: ForecastResponse | null
  air: AirResponse | null
  airStatus: DataStatus
  /** The planner of the place. */
  to: string
}>()
const { t } = useI18n()
const text = usePlannerText()
const titleId = useId()

const { days, next: day } = usePlannerDays(
  () => forecast,
  () => air,
  () => airStatus
)
const title = computed(() =>
  day.value
    ? t('planner.card.titleOf', { day: text.dayWithin(day.value) })
    : t('planner.card.title')
)
const noSmog = computed(() => day.value !== null && smogKnown(day.value) === 'none')
</script>

<template>
  <section
    :aria-labelledby="titleId"
    :aria-busy="!days"
    class="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">{{ title }}</h2>
    <PlannerBest v-if="day" :day="day" :activities="ACTIVITIES" />
    <p v-else-if="days" class="text-sm">{{ t('planner.over') }}</p>
    <div v-else class="grid grid-planner-best gap-x-8">
      <div v-for="activity in ACTIVITIES" :key="activity" class="flex h-9 items-center">
        <UiSkeleton class="h-6 w-full" />
      </div>
    </div>
    <p v-if="noSmog" class="text-caption text-muted">{{ t('planner.smog.none') }}</p>
    <NuxtLink
      :to="to"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent"
    >
      {{ t('planner.card.link') }}<span aria-hidden="true">&nbsp;→</span>
    </NuxtLink>
  </section>
</template>
