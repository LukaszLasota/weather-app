<script setup lang="ts">
import { LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import { useSettingsStore } from '~/stores/settings'
import { buildCompareOption, type ComparePoint } from '~/utils/climate-chart'

// The chart itself, in the browser only and in the charts' lazy chunk.
use([LineChart, GridComponent, TooltipComponent, AriaComponent, CanvasRenderer])

const { points, description } = defineProps<{
  points: ComparePoint[]
  /** The chart's title and summary, for screen readers. */
  description: string
}>()
const f = useFormat()
const settings = useSettingsStore()
const { colors, reducedMotion, narrow, fontFamily } = useChartTheme()

const option = computed(() =>
  buildCompareOption(points, {
    unit: settings.temperatureUnit,
    locale: f.tag.value,
    colors: colors.value,
    description,
    animation: !reducedMotion.value,
    narrow: narrow.value,
    fontFamily
  })
)
</script>

<template>
  <VChart :option="option" autoresize class="h-full w-full" />
</template>
