<script setup lang="ts">
import type { ForecastCurrent } from '@weatherhub/shared'
import { compassPoint } from '~/utils/units'
import { weatherKind } from '~/utils/weather-code'

// Current conditions and when they were fetched (the place's own time).
// While loading (null), placeholders of the same size keep the layout still.
const { current, dataTime = null } = defineProps<{
  current: ForecastCurrent | null
  dataTime?: string | null
}>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const kind = computed(() => weatherKind(current?.weatherCode ?? null, current?.isDay ?? null))

/** "24 km/h from the west"; the direction only with a speed to go with it. */
const wind = computed(() => {
  if (!current) return ''
  const speed = f.wind(current.windSpeed)
  const point = compassPoint(current.windDirection)
  return point && current.windSpeed !== null ? `${speed} ${t(`place.windFrom.${point}`)}` : speed
})

interface Detail {
  key: string
  value?: string
  extra?: string
  /** The wind's words need the whole row on a phone. */
  wide?: boolean
}

const details = computed<Detail[]>(() => [
  { key: 'feelsLike', value: current ? f.temperature(current.apparentTemperature) : undefined },
  { key: 'humidity', value: current ? f.percent(current.humidity) : undefined },
  {
    key: 'wind',
    value: current ? wind.value : undefined,
    extra:
      current && current.windGusts !== null
        ? t('place.now.gusts', { value: f.wind(current.windGusts) })
        : '',
    wide: true
  },
  { key: 'pressure', value: current ? f.pressure(current.pressure) : undefined },
  { key: 'precipitation', value: current ? f.precipitation(current.precipitation) : undefined }
])
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-surface p-5 sm:p-6"
  >
    <div class="flex flex-[1_1_16rem] items-center gap-4">
      <WeatherIcon v-if="current" :kind="kind" :size="72" />
      <UiSkeleton v-else width="4.5rem" height="4.5rem" class="rounded-full" />
      <div class="flex min-w-0 flex-col">
        <div class="flex flex-wrap items-baseline gap-x-2 text-sm">
          <h2 :id="titleId" class="font-semibold text-muted">{{ t('place.now.title') }}</h2>
          <span v-if="current && dataTime" class="text-muted">
            · {{ t('place.dataFrom', { time: dataTime }) }}
          </span>
          <UiSkeleton v-else-if="!current" width="6rem" height="1.25rem" />
        </div>
        <p
          v-if="current"
          class="font-display text-[2.75rem] leading-none font-bold sm:text-[3.5rem]"
        >
          {{ f.temperature(current.temperature) }}
        </p>
        <UiSkeleton v-else width="8rem" height="3.5rem" class="max-sm:h-11!" />
        <p v-if="current" class="mt-1.5">{{ t(`weather.${kind}`) }}</p>
        <UiSkeleton v-else width="12rem" height="1.5rem" class="mt-1.5 max-w-full" />
      </div>
    </div>
    <dl class="grid flex-[1_1_20rem] grid-cols-2 gap-x-6 gap-y-3">
      <div v-for="item in details" :key="item.key" :class="{ 'max-sm:col-span-2': item.wide }">
        <dt class="text-[0.8125rem] text-muted">{{ t(`place.now.${item.key}`) }}</dt>
        <dd v-if="item.value !== undefined" class="font-semibold">
          {{ item.value }}
          <span v-if="item.extra" class="block text-sm font-normal text-muted">
            {{ item.extra }}
          </span>
        </dd>
        <dd v-else>
          <!-- The wind takes two lines (speed, then gusts). -->
          <UiSkeleton width="5rem" :height="item.wide ? '2.75rem' : '1.5rem'" />
        </dd>
      </div>
    </dl>
  </section>
</template>
