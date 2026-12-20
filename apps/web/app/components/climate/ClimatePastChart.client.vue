<script setup lang="ts">
import { BarChart } from 'echarts/charts'
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import { useSettingsStore } from '~/stores/settings'
import { buildPastOption, type PastBar } from '~/utils/climate-chart'

// The chart itself, in the browser only and in the charts' lazy chunk.
use([BarChart, GridComponent, TooltipComponent, AriaComponent, CanvasRenderer])

const { bars, description } = defineProps<{
  bars: PastBar[]
  /** The chart's title and summary, for screen readers. */
  description: string
}>()
const f = useFormat()
const settings = useSettingsStore()
const { colors, reducedMotion, narrow, fontFamily } = useChartTheme()

const option = computed(() =>
  buildPastOption(bars, {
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
