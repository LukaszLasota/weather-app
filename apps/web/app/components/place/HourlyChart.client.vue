<script setup lang="ts">
import type { ForecastHour } from '@weatherhub/shared'
import { BarChart, LineChart } from 'echarts/charts'
import {
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent
} from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import { useSettingsStore } from '~/stores/settings'
import { buildHourlyOption, type ChartColors } from '~/utils/hourly-chart'
import { placeNow } from '~/utils/local-time'

// The chart itself, in the browser only and in its own chunk (the page asks
// for it lazily): ECharts is the largest dependency of the front end.
use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  AriaComponent,
  CanvasRenderer
])

const { hours, utcOffsetSeconds, description } = defineProps<{
  hours: ForecastHour[]
  utcOffsetSeconds: number
  /** The chart's title and summary, for screen readers. */
  description: string
}>()
const { t } = useI18n()
const f = useFormat()
const settings = useSettingsStore()

const TOKENS: Record<keyof ChartColors, string> = {
  text: '--wh-text',
  muted: '--wh-muted',
  border: '--wh-border',
  surface: '--wh-surface',
  warm: '--wh-warm',
  accent: '--wh-accent'
}

function readColors(): ChartColors {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return Object.fromEntries(
    Object.entries(TOKENS).map(([key, token]) => [key, read(token)])
  ) as unknown as ChartColors
}

/** Whether a media query matches, kept up to date while the chart is shown. */
function media(query: string) {
  const list = window.matchMedia?.(query)
  const matches = ref(list?.matches ?? false)
  const onChange = (event: { matches: boolean }) => (matches.value = event.matches)
  list?.addEventListener('change', onChange)
  onBeforeUnmount(() => list?.removeEventListener('change', onChange))
  return matches
}

// The canvas cannot use CSS variables: read the theme's colours now and
// whenever the theme class on <html> changes.
const colors = shallowRef(readColors())
const observer = new MutationObserver(() => (colors.value = readColors()))
observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
onBeforeUnmount(() => observer.disconnect())
const reducedMotion = media('(prefers-reduced-motion: reduce)')
const fontFamily = getComputedStyle(document.body).fontFamily || undefined

// "Now" moves on with the clock: checked every minute while the chart is
// shown. `nowHour` keeps its value within the hour, so the chart redraws
// only when the place's local hour changes.
const clock = shallowRef(new Date())
const timer = window.setInterval(() => (clock.value = new Date()), 60_000)
onBeforeUnmount(() => window.clearInterval(timer))
const nowHour = computed(() => `${placeNow(utcOffsetSeconds, clock.value).slice(0, 13)}:00`)
// Tailwind's sm breakpoint: below it the axis has room for fewer hours.
const narrow = media('(max-width: 39.999rem)')

const option = computed(() =>
  buildHourlyOption(hours, {
    unit: settings.temperatureUnit,
    locale: f.tag.value,
    nowLocal: nowHour.value,
    colors: colors.value,
    labels: {
      now: t('place.hourly.now'),
      temperature: t('place.hourly.temperature'),
      precipitation: t('place.hourly.precipitation'),
      description
    },
    animation: !reducedMotion.value,
    narrow: narrow.value,
    fontFamily
  })
)
</script>

<template>
  <VChart :option="option" autoresize class="h-full w-full" />
</template>
