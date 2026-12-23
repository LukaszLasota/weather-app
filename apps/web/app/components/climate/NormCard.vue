<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import type { ClimateStatus } from '~/composables/useClimate'
import type { ApiFailure } from '~/utils/api'
import { reading, todayOf, verdictTone, weekOf } from '~/utils/climate'

// "Against the normal" on a place page: today's high on the band of the
// 1991–2020 normal, the week's highs against theirs, and a link to the
// climate page. Shows the state of the normals while they are not ready.
const {
  climate,
  status,
  failure = null,
  stalled = false,
  climateLink
} = defineProps<{
  climate: ClimateResponse | null
  status: ClimateStatus
  failure?: ApiFailure | null
  /** The normals were still pending when the page stopped asking again. */
  stalled?: boolean
  climateLink: string
}>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const card = useTemplateRef<HTMLElement>('card')
function onRetry() {
  emit('retry')
  // The button goes away with the message: focus stays on the card.
  card.value?.focus({ preventScroll: true })
}

const TONE = { warm: 'text-warm', cool: 'text-accent', neutral: 'text-muted' } as const

const normals = computed(() => climate?.normals ?? null)
const ready = computed(() => (normals.value?.status === 'ready' ? normals.value : null))
const today = computed(() => {
  const day = climate && todayOf(climate)
  const r = day && reading(day, 'max')
  return r && { ...r, tone: TONE[verdictTone(r.verdict)] }
})
const days = computed(() =>
  climate && ready.value
    ? weekOf(climate).flatMap((day, i) => {
        const r = reading(day, 'max')
        if (!r) return []
        const name = i === 0 ? t('climate.day.today') : f.day(day.date, 'short')
        return [
          {
            date: day.date,
            name,
            value: f.degrees(r.value),
            difference: f.temperatureDelta(r.value - r.normal.mean),
            short: t(`climate.verdictShort.${r.verdict}`),
            tone: TONE[verdictTone(r.verdict)],
            label: t('climate.day.label', {
              day: i === 0 ? t('climate.day.today') : f.day(day.date, 'long'),
              value: f.temperature(r.value),
              mean: f.temperature(r.normal.mean),
              verdict: t(`climate.verdict.${r.verdict}`)
            })
          }
        ]
      })
    : []
)
/** Waiting for the first answer, or for normals the page still asks about. */
const waiting = computed(
  () => status === 'loading' || (normals.value?.status === 'preparing' && !stalled)
)
const capitalised = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)
</script>

<template>
  <section
    ref="card"
    tabindex="-1"
    :aria-labelledby="titleId"
    :aria-busy="waiting"
    class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 focus:outline-none sm:p-6"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 :id="titleId" class="font-display flex flex-wrap items-center gap-2 text-xl font-bold">
        {{ t('climate.card.title') }}
        <UiBadge v-if="ready?.source === 'power'" tone="warm" class="font-sans text-xs">
          {{ t('climate.state.standIn') }}
        </UiBadge>
      </h2>
      <span v-if="ready" class="text-caption text-muted">
        {{ t('climate.card.period', ready.period) }}
      </span>
    </div>

    <template v-if="ready && today">
      <div class="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div>
          <p class="text-sm text-muted">{{ t('climate.card.todayMax') }}</p>
          <p class="font-display text-4xl leading-tight font-bold">
            {{ f.temperature(today.value) }}
          </p>
        </div>
        <p class="min-w-0 grow basis-80 text-lead">
          <strong :class="today.tone"
            >{{ capitalised(t(`climate.verdict.${today.verdict}`)) }}.</strong
          >
          {{
            t('climate.card.usually', {
              mean: f.temperature(today.normal.mean),
              p10: f.temperature(today.normal.p10),
              p90: f.temperature(today.normal.p90)
            })
          }}
        </p>
      </div>
      <ClimateBand :value="today.value" :normal="today.normal" />
      <div>
        <h3 class="mb-2 text-sm font-semibold text-muted">{{ t('climate.card.nextDays') }}</h3>
        <ul class="grid grid-day-tiles gap-2">
          <li
            v-for="day in days"
            :key="day.date"
            class="flex flex-col gap-0.5 rounded-lg border border-border px-2.5 py-2"
          >
            <!-- One sentence for screen readers instead of the tile's pieces. -->
            <span class="sr-only">{{ day.label }}</span>
            <span aria-hidden="true" class="text-caption text-muted">{{ day.name }}</span>
            <span aria-hidden="true" class="font-bold">{{ day.value }}</span>
            <span
              aria-hidden="true"
              class="flex flex-col text-caption font-semibold"
              :class="day.tone"
            >
              <span class="whitespace-nowrap">{{ day.difference }}</span>
              <span class="whitespace-nowrap">{{ day.short }}</span>
            </span>
          </li>
        </ul>
      </div>
    </template>
    <p v-else-if="ready" class="text-muted">{{ t('climate.card.noToday') }}</p>
    <!-- The same parts as above, so little moves when they come. -->
    <template v-else-if="waiting">
      <div class="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div>
          <UiSkeleton class="h-lh w-32 text-sm" />
          <UiSkeleton class="h-lh w-32 text-4xl leading-tight" />
        </div>
        <UiSkeleton class="h-19 min-w-0 grow basis-80 sm:h-13" />
      </div>
      <UiSkeleton class="h-20 w-full sm:h-15" />
      <div>
        <UiSkeleton class="mb-2 h-lh w-64 max-w-full text-sm" />
        <div class="grid grid-day-tiles gap-2">
          <UiSkeleton v-for="day in 8" :key="day" class="h-26" />
        </div>
      </div>
    </template>

    <ClimateNotice
      :climate="climate"
      :failure="status === 'error' ? failure : null"
      :stalled="stalled"
      @retry="onRetry"
    />

    <NuxtLink
      v-if="status !== 'error'"
      :to="climateLink"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('climate.card.link') }}<span aria-hidden="true">&nbsp;→</span>
    </NuxtLink>
  </section>
</template>
