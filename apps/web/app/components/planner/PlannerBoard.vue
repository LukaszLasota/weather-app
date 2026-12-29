<script setup lang="ts">
import { type Activity, type PlannerDay, RATINGS, planDay } from '~/utils/planner'
import { usePlannerText } from '~/composables/usePlannerText'
import { useMedia } from '~/composables/useMedia'

// The activities with their best hours. One of them is open: with the room of
// a desktop its hours are in a card beside the list, else under its row, which
// then also closes. Rendered in the browser only, once there is a forecast.
const { day } = defineProps<{ day: PlannerDay }>()
const { t } = useI18n()
const text = usePlannerText()
/** Tailwind's lg. */
const beside = useMedia('(min-width: 64rem)')

const open = ref<Activity | null>('run')
/** Beside the list there is always one. */
const shown = computed(() => (beside.value ? (open.value ?? 'run') : open.value))

const rows = computed(() =>
  planDay(day).map((plan) => {
    const { activity } = plan
    const name = t(`planner.activity.${activity}`)
    const title = t('planner.table.title', { activity: name, day: text.dayWithin(day) })
    return {
      activity,
      name,
      plan,
      ...text.best(plan),
      note: text.note(plan),
      title,
      caption: t('planner.table.caption', { title }),
      isOpen: shown.value === activity
    }
  })
)
const picked = computed(() => rows.value.find(({ isOpen }) => isOpen) ?? null)
const pickedBest = computed(() => {
  if (!picked.value?.plan.best) return ''
  return `${picked.value.lead} ${picked.value.hours}`
})

const ids = { title: useId(), hours: useId(), hoursTitle: useId() }

async function pick(activity: Activity, event: Event) {
  open.value = !beside.value && open.value === activity ? null : activity
  if (beside.value) return
  // Hours closed above it take the row up, out of sight where the browser does not hold it.
  const row = event.currentTarget as HTMLElement
  await nextTick()
  row.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-planner lg:gap-6">
    <div class="flex min-w-0 flex-col gap-4">
      <section
        :aria-labelledby="ids.title"
        class="flex flex-col gap-3 lg:gap-1 lg:rounded-xl lg:border lg:border-border lg:bg-surface lg:px-2 lg:pt-5 lg:pb-2"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 lg:px-3 lg:pb-2">
          <h2 :id="ids.title" class="font-display text-xl font-bold">{{ t('planner.best') }}</h2>
          <!-- What the bars mean: they are for the eye only, and so is this. -->
          <p aria-hidden="true" class="flex flex-wrap gap-x-4.5 gap-y-1 text-caption text-muted">
            <span v-for="rating in RATINGS" :key="rating" class="flex items-baseline gap-1.5">
              <RatingBar :rating="rating" mark />
              {{ t(`planner.rating.${rating}`) }}
            </span>
          </p>
        </div>
        <ul class="flex flex-col gap-3 lg:gap-1">
          <li
            v-for="row in rows"
            :key="row.activity"
            class="rounded-xl border max-lg:bg-surface"
            :class="
              row.isOpen ? 'border-accent lg:bg-accent-soft' : 'border-border lg:border-transparent'
            "
          >
            <button
              type="button"
              class="grid w-full cursor-pointer gap-x-5 gap-y-1.5 rounded-xl px-4 py-3.5 text-left lg:grid-planner-row lg:p-3"
              :aria-pressed="beside ? row.isOpen : undefined"
              :aria-expanded="beside ? undefined : row.isOpen"
              :aria-controls="row.isOpen ? ids.hours : undefined"
              @click="pick(row.activity, $event)"
            >
              <span class="flex items-center justify-between gap-3">
                <span class="flex min-w-0 flex-col gap-0.5 lg:self-start">
                  <span class="flex items-center gap-2.5 font-semibold">
                    <ActivityIcon :activity="row.activity" />{{ row.name }}
                  </span>
                  <span>
                    <span v-if="row.lead" class="text-caption text-muted">{{
                      `${row.lead} `
                    }}</span>
                    <span class="font-display text-section leading-tight font-bold">{{
                      row.hours
                    }}</span>
                  </span>
                </span>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  class="shrink-0 stroke-muted lg:hidden"
                  :class="{ 'rotate-180': row.isOpen }"
                >
                  <path
                    d="m6 9 6 6 6-6"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
              <span class="flex min-w-0 flex-col gap-1.5">
                <PlannerStrip :day="day" :plan="row.plan" />
                <span v-if="row.note" class="text-caption text-muted">{{ row.note }}</span>
              </span>
            </button>
            <div v-if="row.isOpen && !beside" :id="ids.hours" class="px-3 pb-3 sm:px-4">
              <PlannerHours :day="day" :plan="row.plan" :caption="row.caption" />
            </div>
          </li>
        </ul>
      </section>
      <slot />
    </div>
    <section
      v-if="picked && beside"
      :id="ids.hours"
      :aria-labelledby="ids.hoursTitle"
      class="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-5"
    >
      <div>
        <h2 :id="ids.hoursTitle" class="font-display text-xl font-bold">{{ picked.title }}</h2>
        <p class="text-muted first-letter:uppercase">
          {{ pickedBest || t(picked.plan.rated ? 'planner.badDay' : 'planner.noRating') }}
        </p>
      </div>
      <PlannerHours :day="day" :plan="picked.plan" :caption="picked.caption" />
    </section>
  </div>
</template>
