<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useForecast } from '~/composables/useForecast'
import { useTimed } from '~/composables/useTicks'
import { placeNow } from '~/utils/local-time'
import { weatherKind } from '~/utils/weather-code'

// The next days, a line each; seven of them side by side in a wide tile
// with the room for that (@day-cells, main.css).
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const { forecast, status, stale, failure, retry } = useForecast(() => place, { refresh: true })

const count = computed(() => (wide ? 7 : 4))
/** From today at the place: past midnight the forecast may be from the day before. */
const days = useTimed((now) => {
  if (!forecast.value) return []
  const today = placeNow(forecast.value.location.utcOffsetSeconds, now).slice(0, 10)
  return forecast.value.daily
    .filter(({ date }) => date >= today)
    .slice(0, count.value)
    .map((day) => {
      const kind = weatherKind(day.weatherCode)
      const isToday = day.date === today
      const shown = {
        min: f.degrees(day.temperatureMin),
        max: f.degrees(day.temperatureMax),
        precipitation: f.precipitation(day.precipitationSum)
      }
      return {
        ...shown,
        date: day.date,
        kind,
        name: isToday ? t('place.daily.today') : f.day(day.date, 'short'),
        sentence: t('place.daily.row', {
          ...shown,
          day: isToday ? t('place.daily.today') : f.day(day.date, 'long'),
          weather: t(`weather.${kind}`),
          wind: f.wind(day.windSpeedMax)
        })
      }
    })
})
const time = useTimed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.forecastFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)
</script>

<template>
  <TileState :status="status" :failure="failure" :old="stale ? time : null" @retry="retry()">
    <template #loading>
      <div
        class="flex flex-col gap-1.5"
        :class="{ '@day-cells:grid @day-cells:grid-cols-7': wide }"
      >
        <UiSkeleton
          v-for="n in count"
          :key="n"
          class="h-7 w-full"
          :class="{ '@day-cells:h-34': wide }"
        />
      </div>
    </template>
    <ul class="flex flex-col gap-1.5" :class="{ '@day-cells:grid @day-cells:grid-cols-7': wide }">
      <li
        v-for="day in days"
        :key="day.date"
        class="flex min-h-7 items-center gap-2"
        :class="{
          '@day-cells:flex-col @day-cells:gap-1 @day-cells:rounded-lg @day-cells:border @day-cells:border-border @day-cells:py-2':
            wide
        }"
      >
        <span class="sr-only">{{ day.sentence }}</span>
        <span
          aria-hidden="true"
          class="grow text-sm font-semibold"
          :class="{ '@day-cells:grow-0 @day-cells:text-caption': wide }"
          >{{ day.name }}</span
        >
        <WeatherIcon :kind="day.kind" :size="24" />
        <!-- The lower one first in a line, the higher one on top in a column. -->
        <span
          aria-hidden="true"
          class="w-10 text-right text-muted"
          :class="{ '@day-cells:order-1 @day-cells:w-auto': wide }"
          >{{ day.min }}</span
        >
        <span
          aria-hidden="true"
          class="w-10 text-right font-bold"
          :class="{ '@day-cells:w-auto': wide }"
          >{{ day.max }}</span
        >
        <span
          v-if="wide"
          aria-hidden="true"
          class="order-2 hidden text-caption text-muted @day-cells:block"
          >{{ day.precipitation }}</span
        >
      </li>
    </ul>
  </TileState>
</template>
