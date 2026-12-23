<script setup lang="ts">
import { FORECAST_DAYS, type ForecastDay } from '@weatherhub/shared'
import { useSettingsStore } from '~/stores/settings'
import { weatherKind } from '~/utils/weather-code'

// 16 days, one row each, with the day's range as a bar on a scale shared by
// all rows. Screen readers get one sentence per day; the columns are for the
// eye. `today` is the place's local date, to say "Today" only when it is.
const { days, today = null } = defineProps<{
  days: ForecastDay[] | null
  today?: string | null
}>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const known = (value: number | null): value is number => value !== null && Number.isFinite(value)

const settings = useSettingsStore()

/** Whether a high, rounded as shown in the chosen unit, is at freezing or below. */
const freezing = (celsius: number) =>
  settings.temperatureUnit === 'f'
    ? Math.round((celsius * 9) / 5 + 32) <= 32
    : Math.round(celsius) <= 0

const scale = computed(() => {
  const ranged = (days ?? []).filter((d) => known(d.temperatureMin) && known(d.temperatureMax))
  if (ranged.length === 0) return null
  const low = Math.min(...ranged.map((d) => d.temperatureMin!))
  const high = Math.max(...ranged.map((d) => d.temperatureMax!))
  return { low, span: Math.max(high - low, 1) }
})

const rows = computed(() =>
  (days ?? []).map((day) => {
    const kind = weatherKind(day.weatherCode)
    const isToday = day.date === today
    const min = f.degrees(day.temperatureMin)
    const max = f.degrees(day.temperatureMax)
    const precipitation = f.precipitation(day.precipitationSum)
    const wind = f.wind(day.windSpeedMax)
    const s = scale.value
    const bar =
      s && known(day.temperatureMin) && known(day.temperatureMax)
        ? {
            left: `${((day.temperatureMin - s.low) / s.span) * 100}%`,
            width: `${(Math.max(day.temperatureMax - day.temperatureMin, 0) / s.span) * 100}%`,
            // A day whose shown high is at or below freezing (0 °C, 32 °F)
            // reads as cold at a glance.
            cold: freezing(day.temperatureMax)
          }
        : null
    return {
      date: day.date,
      kind,
      label: isToday ? t('place.daily.today') : f.day(day.date, 'short'),
      min,
      max,
      precipitation,
      wind,
      bar,
      sentence: t('place.daily.row', {
        day: isToday ? t('place.daily.today') : f.day(day.date, 'long'),
        weather: t(`weather.${kind}`),
        min,
        max,
        precipitation,
        wind
      })
    }
  })
)

// The wide columns (wind included) follow the list's own width, not the
// screen's: see --container-daily-wide in main.css.
const COLUMNS =
  'grid grid-daily gap-2 @daily-wide:grid-daily-wide @daily-wide:gap-3 @max-daily-narrow:grid-daily-narrow'
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display mb-2 text-lg font-bold sm:text-xl">
      {{ t('place.daily.title') }}
    </h2>
    <ul class="@container flex flex-col text-sm sm:text-body">
      <li
        aria-hidden="true"
        :class="COLUMNS"
        class="border-b border-border pb-2 text-caption text-muted @max-daily-narrow:hidden"
      >
        <span>{{ t('place.daily.day') }}</span>
        <span />
        <span class="text-right">{{ t('place.daily.min') }}</span>
        <span />
        <span>{{ t('place.daily.max') }}</span>
        <span class="text-right @daily-wide:text-left">{{ t('place.daily.precipitation') }}</span>
        <span class="hidden @daily-wide:block">{{ t('place.daily.wind') }}</span>
      </li>
      <template v-if="days">
        <li
          v-for="row in rows"
          :key="row.date"
          :class="COLUMNS"
          class="min-h-11.5 items-center border-b border-border last:border-b-0 @max-daily-narrow:py-1"
        >
          <span class="sr-only">{{ row.sentence }}</span>
          <span
            aria-hidden="true"
            class="font-semibold @max-daily-narrow:col-span-2 @max-daily-narrow:whitespace-nowrap"
            >{{ row.label }}</span
          >
          <span aria-hidden="true" class="flex"><WeatherIcon :kind="row.kind" /></span>
          <span aria-hidden="true" class="text-right text-muted @max-daily-narrow:text-left">{{
            row.min
          }}</span>
          <span
            aria-hidden="true"
            class="relative h-2 rounded-full bg-track @max-daily-narrow:hidden"
          >
            <span
              v-if="row.bar"
              data-bar
              class="absolute inset-y-0 rounded-full"
              :class="row.bar.cold ? 'bg-accent' : 'bg-warm'"
              :style="{ left: row.bar.left, width: row.bar.width }"
            />
          </span>
          <span aria-hidden="true" class="font-semibold">{{ row.max }}</span>
          <span aria-hidden="true" class="text-right text-muted @daily-wide:text-left">
            {{ row.precipitation }}
          </span>
          <span aria-hidden="true" class="hidden text-muted @daily-wide:block">{{ row.wind }}</span>
        </li>
      </template>
      <template v-else>
        <li
          v-for="n in FORECAST_DAYS"
          :key="n"
          aria-hidden="true"
          class="flex min-h-11.5 items-center border-b border-border last:border-b-0 @max-daily-narrow:min-h-15.25"
        >
          <UiSkeleton class="h-5 w-full" />
        </li>
      </template>
    </ul>
  </section>
</template>
