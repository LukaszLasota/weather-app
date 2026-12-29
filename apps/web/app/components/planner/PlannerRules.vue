<script setup lang="ts">
import { usePlannerText } from '~/composables/usePlannerText'
import { ACTIVITIES, type Condition, RULES, type Range } from '~/utils/planner'

// How the hours are rated, in full: the limits of each activity, from the same
// table the ratings go by, and the rules around them.
const { t } = useI18n()
const text = usePlannerText()
const captionId = useId()

const CONDITIONS: readonly Condition[] = [
  'apparentTemperature',
  'temperature',
  'precipitationProbability',
  'precipitation',
  'windGusts',
  'humidity',
  'smog'
]
const POINTS = ['worst', 'storm', 'dark', 'laundry', 'best', 'smog'] as const

function rangeText(condition: Condition, [low, high]: Range): string {
  if (condition === 'precipitation' && high === 0) return t('planner.rules.dry')
  const from = low === null ? '' : text.value(condition, low)
  const to = high === null ? '' : text.value(condition, high)
  if (from && to) return t('planner.rules.range', { from, to })
  return from ? t('planner.rules.from', { from }) : t('planner.rules.to', { to })
}

const rows = computed(() =>
  CONDITIONS.map((condition) => ({
    condition,
    name: t(`planner.condition.${condition}`),
    unit: text.unit(condition),
    cells: ACTIVITIES.map((activity) => {
      const limit = RULES[activity].limits[condition]
      return {
        activity,
        good: limit ? rangeText(condition, limit.good) : null,
        fair: limit ? rangeText(condition, limit.fair) : null
      }
    })
  }))
)
const CELL = 'border-t border-border py-2.5 pr-3 align-top'
</script>

<template>
  <details class="rounded-xl border border-border bg-surface">
    <summary class="min-h-13 cursor-pointer rounded-xl px-5 py-3.5 font-semibold">
      {{ t('planner.rules.title') }}
    </summary>
    <div class="flex flex-col gap-4 px-5 pb-5">
      <p>{{ t('planner.rules.intro') }}</p>
      <!-- Focusable, so the table scrolls from the keyboard too. -->
      <div role="region" :aria-labelledby="captionId" tabindex="0" class="relative overflow-x-auto">
        <table class="w-full text-sm">
          <caption :id="captionId" class="sr-only">
            {{
              t('planner.rules.caption')
            }}
          </caption>
          <thead>
            <tr class="text-left align-bottom">
              <th scope="col" class="pr-3 pb-2 font-semibold">
                {{ t('planner.rules.condition') }}
              </th>
              <th
                v-for="activity in ACTIVITIES"
                :key="activity"
                scope="col"
                class="pr-3 pb-2 font-semibold"
              >
                {{ t(`planner.activityShort.${activity}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.condition">
              <th scope="row" :class="CELL" class="text-left font-normal">
                {{
                  row.unit
                    ? t('planner.rules.inUnit', { name: row.name, unit: row.unit })
                    : row.name
                }}
              </th>
              <td v-for="cell in row.cells" :key="cell.activity" :class="CELL">
                <template v-if="cell.good">
                  <span class="block font-semibold"
                    ><span class="sr-only">{{ `${t('planner.rating.good')}: ` }}</span
                    >{{ cell.good }}</span
                  >
                  <span v-if="cell.fair !== cell.good" class="block text-muted"
                    ><span class="sr-only">{{ `${t('planner.rating.fair')}: ` }}</span
                    >{{ cell.fair }}</span
                  >
                </template>
                <template v-else>
                  <span aria-hidden="true" class="text-muted">–</span>
                  <span class="sr-only">{{ t('planner.rules.any') }}</span>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul class="flex list-disc flex-col gap-1.5 pl-5">
        <li v-for="point in POINTS" :key="point">{{ t(`planner.rules.point.${point}`) }}</li>
      </ul>
    </div>
  </details>
</template>
