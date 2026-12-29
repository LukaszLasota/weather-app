<script setup lang="ts">
import { type ActivityPlan, type PlannerDay, RULES } from '~/utils/planner'
import { hourText, usePlannerText } from '~/composables/usePlannerText'

// The day hour by hour for one activity: the rating, why, and the three values
// that matter most to it. The units are in the header: on a phone each value
// has room for the number alone.
const { day, plan, caption } = defineProps<{
  day: PlannerDay
  plan: ActivityPlan
  caption: string
}>()
const { t } = useI18n()
const text = usePlannerText()
const captionId = useId()

const NUMBER = 'pl-1.5 text-right whitespace-nowrap tabular-nums sm:pl-6'

const columns = computed(() =>
  RULES[plan.activity].shown.map((condition) => ({
    condition,
    short: t(`planner.column.${condition}`),
    full: t(`planner.condition.${condition}`),
    unit: text.unit(condition)
  }))
)
const rows = computed(() =>
  day.hours.map((hour, i) => {
    const rated = plan.hours[i] ?? null
    return {
      key: hour.time,
      hour: hourText(hour.hour),
      rating: rated?.rating ?? null,
      word: rated ? t(`planner.rating.${rated.rating}`) : t('planner.noData'),
      why: rated ? text.reasons(rated.reasons) : '',
      values: columns.value.map(({ condition }) => ({
        condition,
        text: text.value(condition, hour[condition])
      }))
    }
  })
)
</script>

<template>
  <!-- With large text on a phone the table alone scrolls, from the keyboard too. -->
  <div
    role="region"
    :aria-labelledby="captionId"
    tabindex="0"
    class="@container relative overflow-x-auto"
  >
    <table class="w-full text-body">
      <caption :id="captionId" class="sr-only">
        {{
          caption
        }}
      </caption>
      <thead class="text-caption">
        <tr class="align-bottom">
          <th scope="col" class="py-1 text-left font-semibold">
            {{ t('planner.table.hour') }}
          </th>
          <th scope="col" class="w-full py-1 pl-1.5 text-left font-semibold sm:pl-6">
            {{ t('planner.table.rating') }}
          </th>
          <th
            v-for="column in columns"
            :key="column.condition"
            scope="col"
            :class="NUMBER"
            class="py-1 font-semibold"
          >
            <span aria-hidden="true">{{ column.short }}</span>
            <span class="sr-only">{{ column.full }}</span>
            <span class="block font-normal text-muted">{{ column.unit }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" class="align-top">
          <th scope="row" class="py-1.25 text-left font-normal tabular-nums">{{ row.hour }}</th>
          <td class="py-1.25 pl-1.5 sm:pl-6">
            <span class="flex items-baseline gap-2">
              <RatingBar :rating="row.rating" mark class="@max-planner-hours:hidden" />
              <span :class="{ 'font-semibold': row.rating === 'good' }">{{ row.word }}</span>
            </span>
            <span
              v-if="row.why"
              class="block pl-4.5 text-caption text-muted @max-planner-hours:pl-0"
              >{{ row.why }}</span
            >
          </td>
          <td v-for="value in row.values" :key="value.condition" :class="NUMBER" class="py-1.25">
            {{ value.text }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
