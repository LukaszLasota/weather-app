import type { ForecastHour } from '@weatherhub/shared'
import type { EChartsCoreOption } from 'echarts/core'
import { formatLocalDay, formatLocalTime } from './local-time'
import { formatPrecipitation, formatTemperature, type TemperatureUnit } from './units'

// The 48-hour chart: temperature as a line, precipitation as bars on a second
// axis, a line at "now" and at each midnight. Only types come from ECharts
// here, so this file (and its tests) stay out of the chart's lazy chunk.

/** Colours of the current theme, read from the CSS tokens (--wh-*). */
export interface ChartColors {
  text: string
  muted: string
  border: string
  surface: string
  warm: string
  accent: string
}

export interface HourlyChartLabels {
  now: string
  temperature: string
  precipitation: string
  /** What a screen reader hears for the chart: its title and the summary. */
  description: string
}

export interface HourlyChartOptions {
  unit: TemperatureUnit
  /** BCP 47 tag of the page (pl-PL, en-GB). */
  locale: string
  /** The place's local time now, as the API writes times (2026-12-17T15:24). */
  nowLocal: string
  colors: ChartColors
  labels: HourlyChartLabels
  /** False when the user prefers reduced motion. */
  animation: boolean
  /** The page's font, so the canvas text matches the rest. */
  fontFamily?: string
  /** A phone-width chart: an hour on the axis every 12 hours, not every 6. */
  narrow?: boolean
}

type Translate = (key: string, named?: Record<string, unknown>) => string

const known = (value: number | null): value is number => value !== null && Number.isFinite(value)

/** A temperature in the chosen unit, one decimal place, for the chart's data. */
function inUnit(celsius: number | null, unit: TemperatureUnit): number | null {
  if (!known(celsius)) return null
  const value = unit === 'f' ? (celsius * 9) / 5 + 32 : celsius
  return Math.round(value * 10) / 10
}

/** "czw 17, 04:00": hours repeat over two days, so the day comes with them. */
function moment(time: string, locale: string): string {
  return `${formatLocalDay(time, locale, 'short')}, ${formatLocalTime(time, locale)}`
}

export function buildHourlyOption(
  hours: ForecastHour[],
  {
    unit,
    locale,
    nowLocal,
    colors,
    labels,
    animation,
    narrow = false,
    fontFamily = 'sans-serif'
  }: HourlyChartOptions
): EChartsCoreOption {
  const times = hours.map((hour) => hour.time)
  // "Now" sits on the hour it falls in; a stale forecast may not have it.
  const nowHour = `${nowLocal.slice(0, 13)}:00`
  const marks: object[] = times
    .filter((time, i) => i > 0 && time.endsWith('T00:00'))
    .map((time) => ({
      xAxis: time,
      lineStyle: { color: colors.muted, type: [2, 4], width: 1 },
      label: { formatter: formatLocalDay(time, locale, 'short'), color: colors.text, distance: 4 }
    }))
  if (times.includes(nowHour)) {
    marks.push({
      xAxis: nowHour,
      lineStyle: { color: colors.warm, type: 'solid', width: 2 },
      // A row above the days' names: "now" is often a few hours from midnight.
      label: { formatter: labels.now, color: colors.text, fontWeight: 600, distance: 20 }
    })
  }

  const axisLabel = { color: colors.muted, fontSize: 12 }
  return {
    animation,
    textStyle: { fontFamily },
    aria: { enabled: true, label: { description: labels.description }, decal: { show: true } },
    grid: { left: 44, right: 52, top: 48, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colors.surface,
      borderColor: colors.border,
      textStyle: { color: colors.text, fontFamily },
      // From the API's own values, so °F and missing hours read as in the table.
      formatter: (params: { dataIndex: number }[]) => {
        const hour = hours[params[0]?.dataIndex ?? -1]
        if (!hour) return ''
        return [
          moment(hour.time, locale),
          `${labels.temperature}: ${formatTemperature(hour.temperature, unit, locale)}`,
          `${labels.precipitation}: ${formatPrecipitation(hour.precipitation, locale)}`
        ].join('<br>')
      }
    },
    xAxis: {
      type: 'category',
      data: times,
      boundaryGap: true,
      axisLine: { lineStyle: { color: colors.border } },
      axisTick: { show: false },
      axisLabel: {
        ...axisLabel,
        interval: narrow ? 11 : 5,
        formatter: (time: string) => formatLocalTime(time, locale)
      }
    },
    yAxis: [
      {
        type: 'value',
        scale: true,
        minInterval: 1,
        splitLine: { lineStyle: { color: colors.border } },
        axisLabel: {
          ...axisLabel,
          formatter: (value: number) => `${new Intl.NumberFormat(locale).format(value)}°`
        }
      },
      {
        type: 'value',
        min: 0,
        // Light rain should look light: the axis reaches at least 2 mm, and
        // a whole number so the top tick reads cleanly.
        max: (extent: { max: number }) => Math.max(Math.ceil(extent.max), 2),
        splitLine: { show: false },
        axisLabel: {
          ...axisLabel,
          formatter: (value: number) => formatPrecipitation(value, locale)
        }
      }
    ],
    series: [
      {
        name: labels.precipitation,
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 8,
        // Solid: the accent has 3:1 against the card in both themes (WCAG 1.4.11);
        // a see-through bar would not.
        itemStyle: { color: colors.accent },
        data: hours.map((hour) => (known(hour.precipitation) ? hour.precipitation : null))
      },
      {
        name: labels.temperature,
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        connectNulls: false,
        lineStyle: { color: colors.warm, width: 3 },
        itemStyle: { color: colors.warm },
        data: hours.map((hour) => inUnit(hour.temperature, unit)),
        markLine: { symbol: 'none', silent: true, label: { position: 'end' }, data: marks }
      }
    ]
  }
}

/**
 * The chart in one sentence: lowest and highest temperature with their hours
 * and the total precipitation. The first hour wins a tie.
 */
export function hourlySummary(
  hours: ForecastHour[],
  unit: TemperatureUnit,
  locale: string,
  t: Translate
): string {
  let low: ForecastHour | null = null
  let high: ForecastHour | null = null
  for (const hour of hours) {
    if (!known(hour.temperature)) continue
    if (!low || hour.temperature < low.temperature!) low = hour
    if (!high || hour.temperature > high.temperature!) high = hour
  }
  if (!low || !high) return t('place.hourly.noData')
  const range = {
    min: formatTemperature(low.temperature, unit, locale),
    minAt: moment(low.time, locale),
    max: formatTemperature(high.temperature, unit, locale),
    maxAt: moment(high.time, locale)
  }
  const wet = hours.map((hour) => hour.precipitation).filter(known)
  if (wet.length === 0) return t('place.hourly.summaryNoPrecipitation', range)
  const total = wet.reduce((sum, mm) => sum + mm, 0)
  return t('place.hourly.summary', { ...range, precipitation: formatPrecipitation(total, locale) })
}
