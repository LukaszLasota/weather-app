<script setup lang="ts">
import {
  type ActivityPlan,
  FIRST_HOUR,
  LAST_HOUR,
  type PlannerDay,
  type Rating
} from '~/utils/planner'

// The day at a glance, a bar for each hour from 6:00 to 23:00. The hours
// without a rating (gone by, or past the forecast) keep their room, so the
// same hour is at the same place on every day. For the eye only: the best
// hours are written beside it, and all of them in the table.
const { day, plan } = defineProps<{ day: PlannerDay; plan: ActivityPlan }>()

const bars = computed(() => {
  const ratings = new Map<number, Rating>()
  day.hours.forEach(({ hour }, i) => {
    const rated = plan.hours[i]
    if (rated) ratings.set(hour, rated.rating)
  })
  return Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => {
    const hour = FIRST_HOUR + i
    return { hour, rating: ratings.get(hour) ?? null }
  })
})
</script>

<template>
  <span aria-hidden="true" class="block">
    <span class="grid h-7.5 auto-cols-fr grid-flow-col items-end gap-0.5">
      <RatingBar v-for="{ hour, rating } in bars" :key="hour" :rating="rating" />
    </span>
    <span
      class="grid auto-cols-fr grid-flow-col gap-0.5 border-t border-input-border pt-0.5 text-xs text-muted"
    >
      <span v-for="{ hour } in bars" :key="hour" class="whitespace-nowrap">{{
        hour % 3 === 0 ? hour : ''
      }}</span>
    </span>
  </span>
</template>
