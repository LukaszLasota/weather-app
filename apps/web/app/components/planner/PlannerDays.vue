<script setup lang="ts">
import { FIRST_HOUR, LAST_HOUR, type PlannerDay } from '~/utils/planner'
import { hourText, usePlannerText } from '~/composables/usePlannerText'

// Which of the days of the forecast the planner shows: today, tomorrow, the
// day after. A day the forecast has a part of says which.
const { days } = defineProps<{ days: readonly PlannerDay[] }>()
/** The date of the day. */
const picked = defineModel<string>({ required: true })
const { t } = useI18n()
const f = useFormat()
const text = usePlannerText()
const name = useId()

const choices = computed(() =>
  days.map((day) => {
    const from = day.hours[0]!.hour
    const to = day.hours.at(-1)!.hour + 1
    const late = from > FIRST_HOUR
    const part = late && to < LAST_HOUR ? 'fromTo' : late ? 'from' : to < LAST_HOUR ? 'to' : 'whole'
    return {
      date: day.date,
      name: text.dayName(day),
      about: t(`planner.day.part.${part}`, {
        day: f.day(day.date, 'medium'),
        from: hourText(from),
        to: hourText(to)
      })
    }
  })
)
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 font-semibold">{{ t('planner.day.label') }}</legend>
    <div class="flex flex-wrap gap-2">
      <UiChoice
        v-for="choice in choices"
        :key="choice.date"
        v-model="picked"
        :value="choice.date"
        :name="name"
        class="bg-surface"
      >
        <UiChoiceText :name="choice.name" :about="choice.about" />
      </UiChoice>
    </div>
  </fieldset>
</template>
