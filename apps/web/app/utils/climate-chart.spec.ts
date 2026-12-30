import { describe, expect, it } from 'vitest'
import {
  buildPastOption,
  buildWeekOption,
  buildCompareOption,
  buildYearsOption,
  deltaToUnit,
  toUnit,
  type ClimateChartOptions,
  type WeekPoint
} from './climate-chart'

const colors = {
  text: '#0f172a',
  muted: '#475569',
  border: '#e2e8f0',
  surface: '#ffffff',
  warm: '#c2410c',
  accent: '#1d4ed8'
}
const options = (change: Partial<ClimateChartOptions> = {}): ClimateChartOptions => ({
  unit: 'c',
  locale: 'pl-PL',
  colors,
  animation: true,
  ...change
})

interface Series {
  data: unknown[]
  stack?: string
  stackStrategy?: string
  areaStyle?: object
  label?: { formatter: (p: { value: number | null }) => string }
}
const series = (option: object) => (option as { series: Series[] }).series

const points: WeekPoint[] = [
  { label: 'dziś', value: 8.4, mean: 2.7, p10: -3.4, p90: 8.7, tooltip: ['dziś', '8,4 °C'] },
  { label: 'pon 21', value: 9.4, mean: 2.6, p10: -3.5, p90: 8.6, tooltip: ['pon'] },
  { label: 'wt 22', value: null, mean: null, p10: null, p90: null, tooltip: [] }
]

describe('units for charts', () => {
  it('converts a temperature and a difference', () => {
    expect(toUnit(10, 'f')).toBe(50)
    expect(deltaToUnit(10, 'f')).toBe(18)
    expect(toUnit(null, 'c')).toBeNull()
    expect(deltaToUnit(Number.NaN, 'c')).toBeNull()
  })
})

describe('buildWeekOption', () => {
  it('stacks the band from the 10th to the 90th percentile under the mean and the values', () => {
    const [low, width, mean, value] = series(buildWeekOption(points, options()))
    expect(low!.stack).toBe('band')
    expect(width!.stack).toBe('band')
    // A negative 10th percentile must be the band's base, not stacked apart.
    expect([low!.stackStrategy, width!.stackStrategy]).toEqual(['all', 'all'])
    expect(width!.areaStyle).toBeDefined()
    expect(low!.data).toEqual([-3.4, -3.5, null])
    expect(width!.data[0]).toBeCloseTo(12.1, 5)
    expect(width!.data[2]).toBeNull()
    expect(mean!.data).toEqual([2.7, 2.6, null])
    expect(value!.data.slice(1)).toEqual([9.4, null])
    expect(value!.label!.formatter({ value: 8.4 })).toBe('8°')
    expect(value!.label!.formatter({ value: null })).toBe('')
  })

  it('draws in °F when chosen, the band in °F too', () => {
    const [low, width, , value] = series(buildWeekOption(points, options({ unit: 'f' })))
    expect(low!.data[0]).toBe(25.9)
    expect(width!.data[0]).toBeCloseTo(21.8, 5)
    expect(value!.data[0]).toMatchObject({ value: 47.1 })
  })

  it('leaves its description to its box, and shows the tooltip of the day', () => {
    const option = buildWeekOption(points, options()) as {
      aria: { enabled: boolean; label: { enabled: boolean } }
      tooltip: { formatter: (p: { dataIndex: number }[]) => string }
    }
    expect(option.aria).toMatchObject({ enabled: true, label: { enabled: false } })
    expect(option.tooltip.formatter([{ dataIndex: 0 }])).toBe('dziś<br>8,4 °C')
    expect(option.tooltip.formatter([])).toBe('')
  })

  it('keeps its numbers readable over the lines, and the first one off the axis', () => {
    const { series } = buildWeekOption(points, options()) as {
      series: { data: unknown[]; label?: Record<string, unknown> }[]
    }
    const { data, label } = series.at(-1)!
    expect(label).toMatchObject({ textBorderColor: options().colors.surface, textBorderWidth: 3 })
    expect(data[0]).toEqual({ value: 8.4, label: { align: 'left' } })
    expect(data.slice(1)).toEqual([9.4, null])
  })

  it('puts the day under its weekday on a phone', () => {
    type Axis = { xAxis: { axisLabel: { formatter: (label: string) => string } } }
    const wide = buildWeekOption(points, options()) as Axis
    const phone = buildWeekOption(points, options({ narrow: true })) as Axis
    expect(wide.xAxis.axisLabel.formatter('pon 21')).toBe('pon 21')
    expect(phone.xAxis.axisLabel.formatter('pon 21')).toBe('pon\n21')
    expect(phone.xAxis.axisLabel.formatter('dziś')).toBe('dziś')
  })
})

describe('buildPastOption', () => {
  it('draws warmer days in the warm colour and cooler ones in the accent', () => {
    const bars = [
      { label: 'a', difference: 2.04, tooltip: [] },
      { label: 'b', difference: -1.5, tooltip: [] },
      { label: 'c', difference: null, tooltip: [] }
    ]
    const [bar] = series(buildPastOption(bars, options({ unit: 'f' })))
    expect(bar!.data).toEqual([
      { value: 3.7, itemStyle: { color: colors.warm } },
      { value: -2.7, itemStyle: { color: colors.accent } },
      { value: null, itemStyle: { color: colors.muted } }
    ])
  })

  it('labels values just below zero "0°", not "-0°"', () => {
    type Labels = { yAxis: { axisLabel: { formatter: (v: number) => string } } }
    const past = buildPastOption([], options()) as Labels
    expect(past.yAxis.axisLabel.formatter(-0.4)).toBe('0°')
    expect(past.yAxis.axisLabel.formatter(0.4)).toBe('0°')
    expect(past.yAxis.axisLabel.formatter(3)).toBe('+3°')
    const week = buildWeekOption(points, options()) as unknown as Labels
    expect(week.yAxis.axisLabel.formatter(-0.4)).toBe('0°')
    const [, , , value] = series(buildWeekOption(points, options()))
    expect(value!.label!.formatter({ value: -0.3 })).toBe('0°')
  })
})

describe('buildCompareOption', () => {
  it('draws two cities, told apart by colour and dashes, in the chosen unit', () => {
    const points = [
      { year: 1940, a: 7, b: 6, tooltip: ['1940'] },
      { year: 1941, a: 8, b: 6.5, tooltip: ['1941'] }
    ]
    const [a, b] = series(buildCompareOption(points, options({ unit: 'f' }))) as unknown as {
      data: number[]
      lineStyle: { color: string; type?: string }
    }[]
    expect([a!.data, b!.data]).toEqual([
      [44.6, 46.4],
      [42.8, 43.7]
    ])
    expect(a!.lineStyle).toMatchObject({ color: colors.warm })
    expect(a!.lineStyle.type).toBeUndefined()
    expect(b!.lineStyle).toMatchObject({ color: colors.accent, type: 'dashed' })
  })
})

describe('buildYearsOption', () => {
  const years = [1940, 1941, 1950, 1960].map((year, i) => ({
    year,
    mean: 7 + i / 2,
    trend: 7.123 + i / 10,
    tooltip: [String(year)]
  }))
  const label = (option: object) =>
    (option as { xAxis: { axisLabel: { interval: (i: number, v: string) => boolean } } }).xAxis
      .axisLabel.interval

  it('draws each year and the trend, in the chosen unit', () => {
    const [mean, trend] = series(buildYearsOption(years, options({ unit: 'f' })))
    expect(mean!.data).toEqual([44.6, 45.5, 46.4, 47.3])
    // Not rounded to a tenth: a trend is slower than that.
    expect(trend!.data[0]).toBeCloseTo(44.8214, 4)
  })

  it('labels the decades, on a phone every other one', () => {
    const shown = (narrow: boolean) =>
      years
        .filter((p) => label(buildYearsOption(years, options({ narrow })))(0, String(p.year)))
        .map(({ year }) => year)
    expect(shown(false)).toEqual([1940, 1950, 1960])
    expect(shown(true)).toEqual([1940, 1960])
  })
})
