<script setup lang="ts">
import { usePlannerText } from '~/composables/usePlannerText'
import { type Activity, type PlannerDay, planActivity } from '~/utils/planner'

// The best hours of a day in short, a line for each activity: for the card on
// the forecast page and the tile of the dashboard. The planner says the rest.
const {
  day,
  activities,
  compact = false
} = defineProps<{
  day: PlannerDay
  activities: readonly Activity[]
  /** Smaller, with short names: each line fits in a tile. */
  compact?: boolean
}>()
const { t } = useI18n()
const text = usePlannerText()

const rows = computed(() =>
  activities.map((activity) => {
    const plan = planActivity(activity, day)
    const { lead, hours } = text.best(plan)
    // Good hours need no word more.
    const isGood = plan.best?.rating === 'good'
    return {
      activity,
      name: t(`planner.${compact ? 'activityShort' : 'activity'}.${activity}`),
      lead: isGood ? '' : lead,
      hours
    }
  })
)
</script>

<template>
  <ul class="grid grid-planner-best gap-x-8" :class="{ 'text-sm': compact }">
    <li
      v-for="row in rows"
      :key="row.activity"
      class="flex min-h-9 flex-wrap items-center gap-x-2 py-1"
    >
      <ActivityIcon :activity="row.activity" :size="compact ? 18 : 20" />
      <span class="grow">{{ row.name }}</span>
      <span class="ml-auto font-semibold">
        <span v-if="row.lead" class="text-caption font-normal text-muted">{{
          `${row.lead} `
        }}</span>{{ row.hours }}
      </span>
    </li>
  </ul>
</template>
