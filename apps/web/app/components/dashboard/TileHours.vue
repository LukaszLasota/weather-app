<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useForecast } from '~/composables/useForecast'
import { useTimed } from '~/composables/useTicks'
import { useSettingsStore } from '~/stores/settings'
import { rangeOf, totalOf } from '~/utils/dashboard'
import { hourlySummary } from '~/utils/hourly-chart'
import { placeNow } from '~/utils/local-time'
import { weatherKind } from '~/utils/weather-code'

// The next two days hour by hour: four hours ahead as pictures, or, in the
// wide tile, a small chart. The full one, with a table, is on the place's page.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const settings = useSettingsStore()
const { forecast, status, stale, failure, retry } = useForecast(() => place, { refresh: true })

/** Which hours ahead the small tile shows. */
const SHOWN = [1, 4, 7, 10]

/** From the current one: the forecast may be from an hour ago, or from longer. */
const hours = useTimed((now) => {
  if (!forecast.value) return []
  const from = `${placeNow(forecast.value.location.utcOffsetSeconds, now).slice(0, 13)}:00`
  return forecast.value.hourly.filter(({ time }) => time >= from)
})
const time = useTimed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.forecastFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)
/** By the sun that day; unknown in a polar day or night. */
function isDay(at: string): boolean | undefined {
  const day = forecast.value?.daily.find(({ date }) => date === at.slice(0, 10))
  return day?.sunrise && day.sunset ? at >= day.sunrise && at < day.sunset : undefined
}
const cells = computed(() =>
  SHOWN.flatMap((i) => {
    const hour = hours.value[i]
    if (!hour) return []
    const kind = weatherKind(hour.weatherCode, isDay(hour.time))
    return [
      {
        time: hour.time,
        hour: f.time(hour.time),
        kind,
        value: f.degrees(hour.temperature),
        label: t('dashboard.hours.cell', {
          time: f.time(hour.time),
          weather: t(`weather.${kind}`),
          temperature: f.temperature(hour.temperature)
        })
      }
    ]
  })
)
const range = computed(() => rangeOf(hours.value.map(({ temperature }) => temperature)))
const summary = computed(() => {
  if (wide) return hourlySummary(hours.value, settings.temperatureUnit, f.tag.value, t)
  return t('dashboard.hours.summary', {
    min: f.temperature(range.value?.min ?? null),
    max: f.temperature(range.value?.max ?? null),
    precipitation: f.precipitation(totalOf(hours.value.map((hour) => hour.precipitation)))
  })
})
</script>

<template>
  <TileState
    :status="status"
    :failure="failure"
    :none="status === 'ready' && !range ? t('place.hourly.noData') : null"
    :old="stale ? time : null"
    @retry="retry()"
  >
    <template #loading>
      <UiSkeleton class="w-full" :class="wide ? 'h-10 text-sm @day-cells:h-lh' : 'h-18'" />
      <UiSkeleton class="w-full" :class="wide ? 'h-36' : 'h-10'" />
    </template>
    <template v-if="wide">
      <p class="text-sm">{{ summary }}</p>
      <HoursSpark :hours="hours" />
    </template>
    <template v-else>
      <ul class="flex justify-between gap-1">
        <li v-for="cell in cells" :key="cell.time" class="flex flex-col items-center gap-1">
          <span class="sr-only">{{ cell.label }}</span>
          <span aria-hidden="true" class="text-caption text-muted">{{ cell.hour }}</span>
          <WeatherIcon :kind="cell.kind" :size="26" />
          <span aria-hidden="true" class="font-bold">{{ cell.value }}</span>
        </li>
      </ul>
      <p class="text-sm text-muted">{{ summary }}</p>
    </template>
  </TileState>
</template>
