import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ForecastHour } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { forecastFixture } from '../../test/forecast-fixture'
import { buildHourlyOption, hourlySummary, type HourlyChartOptions } from './hourly-chart'

// Read as plain JSON: the i18n module compiles imported locale files.
const messages = (code: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, `../../i18n/locales/${code}.json`), 'utf8'))
const pl = messages('pl')
const en = messages('en')

/** vue-i18n's named interpolation, enough for these messages. */
const translator =
  (messages: unknown) =>
  (key: string, named: Record<string, unknown> = {}) => {
    const message = key
      .split('.')
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages)
    if (typeof message !== 'string') throw new Error(`no message ${key}`)
    return message.replace(/\{(\w+)\}/g, (_, name: string) => String(named[name]))
  }

const nb = (text: string) => text.replaceAll('\u00a0', ' ')

const options = (change: Partial<HourlyChartOptions> = {}): HourlyChartOptions => ({
  unit: 'c',
  locale: 'pl-PL',
  nowLocal: '2026-12-17T15:05',
  colors: {
    text: '#0f172a',
    muted: '#475569',
    border: '#e2e8f0',
    surface: '#ffffff',
    warm: '#c2410c',
    accent: '#1d4ed8'
  },
  labels: { now: 'teraz', temperature: 'Temperatura', precipitation: 'Opad', description: 'x' },
  animation: true,
  ...change
})

interface Series {
  type: string
  data: (number | null)[]
  markLine?: { data: { xAxis: string; label: { formatter: string } }[] }
}
const series = (option: object) => (option as { series: Series[] }).series
const line = (option: object) => series(option).find((s) => s.type === 'line')!
const bars = (option: object) => series(option).find((s) => s.type === 'bar')!

/** 48 hours from 15:00 on 17 December 2026 (the fixture's forecast). */
const hours = (change: (hours: ForecastHour[]) => void = () => {}) =>
  forecastFixture((f) => change(f.hourly)).hourly

describe('buildHourlyOption', () => {
  it('plots 48 hours of temperature and precipitation', () => {
    const option = buildHourlyOption(hours(), options())
    const xAxis = (option as { xAxis: { data: string[] } }).xAxis
    expect(xAxis.data).toHaveLength(48)
    expect(xAxis.data[0]).toBe('2026-12-17T15:00')
    expect(line(option).data).toHaveLength(48)
    expect(bars(option).data).toHaveLength(48)
    expect(line(option).data.slice(0, 3)).toEqual([5, 6, 7])
  })

  it('keeps a missing hour as a gap', () => {
    const option = buildHourlyOption(
      hours((h) => {
        h[3]!.temperature = null
        h[4]!.precipitation = null
      }),
      options()
    )
    expect(line(option).data[3]).toBeNull()
    expect(bars(option).data[4]).toBeNull()
    expect((line(option) as { connectNulls?: boolean }).connectNulls).toBe(false)
  })

  it('marks now on the hour it falls in, and each midnight with its day', () => {
    const marks = line(buildHourlyOption(hours(), options())).markLine!.data
    expect(marks.map((m) => [m.xAxis, m.label.formatter])).toEqual([
      ['2026-12-18T00:00', 'pt 18'],
      ['2026-12-19T00:00', 'sob 19'],
      ['2026-12-17T15:00', 'teraz']
    ])
  })

  it('leaves now out when the forecast does not reach it', () => {
    const marks = line(buildHourlyOption(hours(), options({ nowLocal: '2026-12-20T09:30' })))
      .markLine!.data
    expect(marks.map((m) => m.label.formatter)).not.toContain('teraz')
  })

  it('labels every 6th hour, or every 12th on a phone', () => {
    const interval = (narrow: boolean) =>
      (
        buildHourlyOption(hours(), options({ narrow })) as {
          xAxis: { axisLabel: { interval: number } }
        }
      ).xAxis.axisLabel.interval
    expect(interval(false)).toBe(5)
    expect(interval(true)).toBe(11)
  })

  it('draws precipitation solid, on an axis of at least 2 whole millimetres', () => {
    const option = buildHourlyOption(hours(), options()) as {
      yAxis: { max?: (extent: { max: number }) => number }[]
    }
    const bar = bars(option) as unknown as { itemStyle: Record<string, unknown> }
    expect(bar.itemStyle).toEqual({ color: '#1d4ed8' })
    const max = option.yAxis[1]!.max!
    expect(max({ max: 0 })).toBe(2)
    expect(max({ max: 3.7 })).toBe(4)
  })

  it('converts temperatures to °F', () => {
    const option = buildHourlyOption(
      hours((h) => (h[0]!.temperature = 6.8)),
      options({ unit: 'f' })
    )
    expect(line(option).data[0]).toBe(44.2)
  })

  it('describes itself for screen readers and can skip animation', () => {
    const option = buildHourlyOption(
      hours(),
      options({ animation: false, labels: { ...options().labels, description: 'Wykres' } })
    ) as { animation: boolean; aria: { enabled: boolean; label: { description: string } } }
    expect(option.animation).toBe(false)
    expect(option.aria.enabled).toBe(true)
    expect(option.aria.label.description).toBe('Wykres')
  })

  it('shows the hour and the values from the API in the tooltip', () => {
    const option = buildHourlyOption(hours(), options({ unit: 'f' })) as {
      tooltip: { formatter: (p: { dataIndex: number }[]) => string }
    }
    expect(nb(option.tooltip.formatter([{ dataIndex: 0 }]))).toBe(
      'czw 17, 15:00<br>Temperatura: 41 °F<br>Opad: 0 mm'
    )
    expect(option.tooltip.formatter([])).toBe('')
  })
})

describe('hourlySummary', () => {
  it('gives the range with its hours and the total precipitation', () => {
    const data = hours((h) => {
      h[13]!.temperature = 1.8 // 18 December, 04:00
      h[5]!.precipitation = 1.2
      h[30]!.precipitation = 2.2
    })
    expect(nb(hourlySummary(data, 'c', 'pl-PL', translator(pl)))).toBe(
      'Od 1,8 °C (pt 18, 04:00) do 9 °C (czw 17, 19:00), opad razem 3,4 mm.'
    )
    expect(nb(hourlySummary(data, 'f', 'en-GB', translator(en)))).toBe(
      'From 35.2 °F (Fri 18, 04:00) to 48.2 °F (Thu 17, 19:00), 3.4 mm of precipitation in total.'
    )
  })

  it('leaves precipitation out when the model has none', () => {
    const data = hours((h) => h.forEach((hour) => (hour.precipitation = null)))
    expect(nb(hourlySummary(data, 'c', 'pl-PL', translator(pl)))).toBe(
      'Od 5 °C (czw 17, 15:00) do 9 °C (czw 17, 19:00).'
    )
  })

  it('says so when there are no temperatures', () => {
    const data = hours((h) => h.forEach((hour) => (hour.temperature = null)))
    expect(hourlySummary(data, 'c', 'pl-PL', translator(pl))).toBe(
      'Model nie podał prognozy godzinowej.'
    )
    expect(hourlySummary([], 'c', 'pl-PL', translator(pl))).toBe(
      'Model nie podał prognozy godzinowej.'
    )
  })
})
