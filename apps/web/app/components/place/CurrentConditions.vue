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
    <div class="flex grow basis-64 items-center gap-4">
      <WeatherIcon v-if="current" :kind="kind" :size="72" />
      <UiSkeleton v-else round class="size-18" />
      <div class="flex min-w-0 flex-col">
        <div class="flex flex-wrap items-baseline gap-x-2 text-sm">
          <h2 :id="titleId" class="font-semibold text-muted">{{ t('place.now.title') }}</h2>
          <span v-if="current && dataTime" class="text-muted">
            · {{ t('place.dataFrom', { time: dataTime }) }}
          </span>
          <UiSkeleton v-else-if="!current" class="h-lh w-24" />
        </div>
        <p
          v-if="current"
          class="font-display text-display leading-none font-bold sm:text-display-lg"
        >
          {{ f.temperature(current.temperature) }}
        </p>
        <UiSkeleton
          v-else
          class="h-lh w-32 font-display text-display leading-none sm:text-display-lg"
        />
        <p v-if="current" class="mt-1.5">{{ t(`weather.${kind}`) }}</p>
        <UiSkeleton v-else class="mt-1.5 h-lh w-48 max-w-full" />
      </div>
    </div>
    <dl class="grid grow basis-80 grid-cols-2 gap-x-6 gap-y-3">
      <div v-for="item in details" :key="item.key" :class="{ 'max-sm:col-span-2': item.wide }">
        <dt class="text-caption text-muted">{{ t(`place.now.${item.key}`) }}</dt>
        <dd v-if="item.value !== undefined" class="font-semibold">
          {{ item.value }}
          <span v-if="item.extra" class="block text-sm font-normal text-muted">
            {{ item.extra }}
          </span>
        </dd>
        <dd v-else>
          <UiSkeleton class="h-lh w-20" />
          <!-- The wind's second line: the gusts, in text-sm. -->
          <UiSkeleton v-if="item.wide" class="h-lh w-16 text-sm" />
        </dd>
      </div>
    </dl>
  </section>
</template>
