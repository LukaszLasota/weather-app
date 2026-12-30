import type { EChartsCoreOption } from 'echarts/core'
import type { ChartColors } from './hourly-chart'
import type { TemperatureUnit } from './units'

// The climate charts: a week of values on the band of their normal, 30 days
// of differences from the normal as bars, and every year with the trend. Only types come from
// ECharts here, so this file (and its tests) stay out of the chart's chunk.

export interface ClimateChartOptions {
  unit: TemperatureUnit
  /** BCP 47 tag of the page (pl-PL, en-GB). */
  locale: string
  colors: ChartColors
  /** False when the user prefers reduced motion. */
  animation: boolean
  fontFamily?: string
  /** A phone-width chart: fewer labels on the axis. */
  narrow?: boolean
}

/** A day of the week chart, in °C; `tooltip` lines are already in words. */
export interface WeekPoint {
  label: string
  value: number | null
  mean: number | null
  p10: number | null
  p90: number | null
  tooltip: string[]
}

/** A day of the 30-day chart: its difference from the normal, in °C. */
export interface PastBar {
  label: string
  difference: number | null
  tooltip: string[]
}

/** A year of the archive chart, in °C. */
export interface YearPoint {
  year: number
  mean: number
  /** The trend line at this year. */
  trend: number
  tooltip: string[]
}

/** A year of the chart of two cities, in °C. */
export interface ComparePoint {
  year: number
  a: number
  b: number
  tooltip: string[]
}

const known = (value: number | null): value is number => value !== null && Number.isFinite(value)

/** A whole number for a label: -0.4 rounds to "0", not "-0". */
const whole = (format: Intl.NumberFormat, value: number) => format.format(Math.round(value) + 0)

/** A temperature in the chosen unit, one decimal place. */
export function toUnit(celsius: number | null, unit: TemperatureUnit): number | null {
  if (!known(celsius)) return null
  return Math.round((unit === 'f' ? (celsius * 9) / 5 + 32 : celsius) * 10) / 10
}

/** A difference of temperatures in the chosen unit (no 32° offset). */
export function deltaToUnit(celsius: number | null, unit: TemperatureUnit): number | null {
  if (!known(celsius)) return null
  return Math.round((unit === 'f' ? (celsius * 9) / 5 : celsius) * 10) / 10
}

function base(
  { colors, animation, fontFamily = 'sans-serif' }: ClimateChartOptions,
  lines: string[][]
) {
  return {
    animation,
    textStyle: { fontFamily },
    // Patterns besides colours; UiChartBox says what the chart shows.
    aria: { enabled: true, label: { enabled: false }, decal: { show: true } },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colors.surface,
      borderColor: colors.border,
      textStyle: { color: colors.text, fontFamily },
      formatter: (params: { dataIndex: number }[]) =>
        (lines[params[0]?.dataIndex ?? -1] ?? []).join('<br>')
    }
  }
}

function axisLabel(colors: ChartColors) {
  return { color: colors.muted, fontSize: 12 }
}

export function buildWeekOption(
  points: WeekPoint[],
  options: ClimateChartOptions
): EChartsCoreOption {
  const { unit, locale, colors, narrow = false } = options
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const low = points.map((p) => toUnit(p.p10, unit))
  const high = points.map((p) => toUnit(p.p90, unit))
  // The band is the 10th percentile plus the width up to the 90th, stacked.
  // 'all': a negative 10th percentile is the base too (the default stacks
  // negative and positive values apart, which would start the band at 0).
  const width = high.map((h, i) => (h === null || low[i] === null ? null : h - low[i]!))
  const values = points.map((p, i) => {
    const value = toUnit(p.value, unit)
    // Centred over the first point it would lie on the numbers of the axis.
    return i === 0 && value !== null ? { value, label: { align: 'left' } } : value
  })
  const quiet = {
    stack: 'band',
    stackStrategy: 'all',
    showSymbol: false,
    silent: true,
    lineStyle: { opacity: 0 }
  }
  return {
    ...base(
      options,
      points.map((p) => p.tooltip)
    ),
    grid: { left: 44, right: 16, top: 28, bottom: narrow ? 40 : 28 },
    xAxis: {
      type: 'category',
      data: points.map((p) => p.label),
      boundaryGap: false,
      axisLine: { lineStyle: { color: colors.border } },
      axisTick: { show: false },
      // On a phone the day goes under its weekday, so 8 labels fit.
      axisLabel: {
        ...axisLabel(colors),
        interval: 0,
        formatter: (label: string) => (narrow ? label.replace(' ', '\n') : label)
      }
    },
    yAxis: {
      type: 'value',
      scale: true,
      minInterval: 1,
      splitLine: { lineStyle: { color: colors.border } },
      axisLabel: { ...axisLabel(colors), formatter: (v: number) => `${whole(number, v)}°` }
    },
    series: [
      { type: 'line', data: low, ...quiet },
      {
        type: 'line',
        data: width,
        ...quiet,
        areaStyle: { color: colors.accent, opacity: 0.18 }
      },
      {
        type: 'line',
        data: points.map((p) => toUnit(p.mean, unit)),
        showSymbol: false,
        silent: true,
        lineStyle: { color: colors.text, type: 'dashed', width: 2 }
      },
      {
        type: 'line',
        data: values,
        symbol: 'circle',
        symbolSize: 9,
        lineStyle: { color: colors.warm, width: 3 },
        itemStyle: { color: colors.warm, borderColor: colors.surface, borderWidth: 2 },
        label: {
          show: true,
          position: 'top',
          color: colors.text,
          fontWeight: 600,
          // Readable also where a line goes behind it.
          textBorderColor: colors.surface,
          textBorderWidth: 3,
          formatter: ({ value }: { value: number | null }) =>
            value === null ? '' : `${whole(number, value)}°`
        }
      }
    ]
  }
}

export function buildPastOption(bars: PastBar[], options: ClimateChartOptions): EChartsCoreOption {
  const { unit, locale, colors, narrow = false } = options
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  return {
    ...base(
      options,
      bars.map((b) => b.tooltip)
    ),
    grid: { left: 44, right: 16, top: 16, bottom: 28 },
    xAxis: {
      type: 'category',
      data: bars.map((b) => b.label),
      axisLine: { lineStyle: { color: colors.text, opacity: 0.6 } },
      axisTick: { show: false },
      axisLabel: { ...axisLabel(colors), interval: narrow ? 9 : 6 }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: colors.border } },
      axisLabel: {
        ...axisLabel(colors),
        formatter: (v: number) => `${Math.round(v) > 0 ? '+' : ''}${whole(number, v)}°`
      }
    },
    series: [
      {
        type: 'bar',
        barCategoryGap: '25%',
        data: bars.map((b) => {
          const value = deltaToUnit(b.difference, unit)
          // Solid colours: both have 3:1 against the card in both themes (WCAG 1.4.11).
          const color = !value ? colors.muted : value > 0 ? colors.warm : colors.accent
          return { value, itemStyle: { color } }
        })
      }
    ]
  }
}

/** What the charts of years share: everything but their lines. */
function yearsBase(points: { year: number; tooltip: string[] }[], options: ClimateChartOptions) {
  const { locale, colors, narrow = false } = options
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const everyYears = narrow ? 20 : 10
  return {
    ...base(
      options,
      points.map((p) => p.tooltip)
    ),
    grid: { left: 44, right: 16, top: 16, bottom: 28 },
    xAxis: {
      type: 'category',
      data: points.map((p) => String(p.year)),
      boundaryGap: false,
      axisLine: { lineStyle: { color: colors.border } },
      axisTick: { show: false },
      axisLabel: {
        ...axisLabel(colors),
        interval: (_index: number, year: string) => Number(year) % everyYears === 0
      }
    },
    yAxis: {
      type: 'value',
      scale: true,
      minInterval: 1,
      splitLine: { lineStyle: { color: colors.border } },
      axisLabel: { ...axisLabel(colors), formatter: (v: number) => `${whole(number, v)}°` }
    }
  }
}

/** A line of yearly means; its points show under the pointer. */
const yearsLine = (values: number[], color: string, options: ClimateChartOptions) => ({
  type: 'line',
  data: values.map((value) => toUnit(value, options.unit)),
  showSymbol: false,
  symbol: 'circle',
  symbolSize: 9,
  lineStyle: { color, width: 2 },
  itemStyle: { color, borderColor: options.colors.surface, borderWidth: 2 }
})

export function buildYearsOption(
  points: YearPoint[],
  options: ClimateChartOptions
): EChartsCoreOption {
  const { unit, colors } = options
  return {
    ...yearsBase(points, options),
    series: [
      yearsLine(
        points.map((p) => p.mean),
        colors.warm,
        options
      ),
      {
        type: 'line',
        // Not rounded like the values, or a slow change would be drawn in steps.
        data: points.map((p) => (unit === 'f' ? (p.trend * 9) / 5 + 32 : p.trend)),
        showSymbol: false,
        silent: true,
        lineStyle: { color: colors.text, type: 'dashed', width: 2 }
      }
    ]
  }
}

/** Two cities: told apart by the dashes too, not by colour alone. */
export function buildCompareOption(
  points: ComparePoint[],
  options: ClimateChartOptions
): EChartsCoreOption {
  const { colors } = options
  const second = yearsLine(
    points.map((p) => p.b),
    colors.accent,
    options
  )
  return {
    ...yearsBase(points, options),
    series: [
      yearsLine(
        points.map((p) => p.a),
        colors.warm,
        options
      ),
      { ...second, lineStyle: { ...second.lineStyle, type: 'dashed' } }
    ]
  }
}
