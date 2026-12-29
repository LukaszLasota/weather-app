import { describe, expect, it } from 'vitest'
import {
  compassPoint,
  formatConcentration,
  formatCoordinates,
  formatDecimal,
  formatDegrees,
  formatDistance,
  formatLevel,
  formatLevelChange,
  formatPercent,
  formatPrecipitation,
  formatPressure,
  formatSnow,
  formatTemperature,
  formatTemperatureDelta,
  formatWhole,
  formatWind,
  temperatureNumber,
  windNumber
} from './units'

// Values and units are joined with a no-break space, so they never wrap apart.
const nb = (text: string) => text.replaceAll(' ', '\u00a0')

describe('formatTemperature', () => {
  it.each([
    [6.8, 'c', 'pl', '6,8 °C'],
    [6.8, 'c', 'en', '6.8 °C'],
    [0, 'f', 'en', '32 °F'],
    [-12.25, 'c', 'pl', '-12,3 °C'],
    [-0.04, 'c', 'pl', '0 °C'],
    [-0.05, 'c', 'pl', '-0,1 °C'],
    [20, 'f', 'pl', '68 °F']
  ] as const)('%d in %s for %s is %s', (value, unit, locale, expected) => {
    expect(formatTemperature(value, unit, locale)).toBe(nb(expected))
  })

  it('shows a dash for a missing value or one that is not a number', () => {
    expect(formatTemperature(null, 'c', 'pl')).toBe('—')
    expect(formatTemperature(Number.NaN, 'c', 'pl')).toBe('—')
    expect(formatTemperature(Number.POSITIVE_INFINITY, 'f', 'en')).toBe('—')
    expect(formatWind(Number.NaN, 'ms', 'pl')).toBe('—')
    expect(compassPoint(Number.NaN)).toBeNull()
  })
})

describe('formatWind', () => {
  it.each([
    [36, 'ms', 'pl', '10 m/s'],
    [11.2, 'kmh', 'pl', '11 km/h'],
    [11.2, 'ms', 'pl', '3,1 m/s'],
    [16.09344, 'mph', 'en', '10 mph']
  ] as const)('%d km/h as %s for %s is %s', (value, unit, locale, expected) => {
    expect(formatWind(value, unit, locale)).toBe(nb(expected))
  })

  it('shows a dash for a missing value', () => {
    expect(formatWind(null, 'kmh', 'en')).toBe('—')
  })
})

describe('other values', () => {
  it('formats precipitation in mm, pressure in hPa and percentages', () => {
    expect(formatPrecipitation(0.25, 'pl')).toBe(nb('0,3 mm'))
    expect(formatPrecipitation(null, 'pl')).toBe('—')
    expect(formatPressure(1013.7, 'en')).toBe(nb('1014 hPa'))
    expect(formatPressure(null, 'en')).toBe('—')
    expect(formatPercent(96, 'pl')).toBe('96%')
    expect(formatPercent(96, 'en')).toBe('96%')
    expect(formatPercent(null, 'en')).toBe('—')
  })
})

describe('compassPoint', () => {
  it.each([
    [0, 'N'],
    [350, 'N'],
    [22.4, 'N'],
    [22.5, 'NE'],
    [90, 'E'],
    [200, 'S'],
    [247.5, 'W'],
    [315, 'NW'],
    [360, 'N']
  ] as const)('%d° is %s', (degrees, expected) => {
    expect(compassPoint(degrees)).toBe(expected)
  })

  it('has no point for a missing direction', () => {
    expect(compassPoint(null)).toBeNull()
  })
})

describe('formatDegrees', () => {
  it.each([
    [6.8, 'c', 'pl', '7°'],
    [-4.2, 'c', 'pl', '-4°'],
    [-0.4, 'c', 'pl', '0°'],
    [0, 'f', 'en', '32°'],
    [null, 'c', 'en', '—']
  ] as const)('%s in %s for %s is %s', (value, unit, locale, expected) => {
    expect(formatDegrees(value, unit, locale)).toBe(expected)
  })
})

describe('formatCoordinates', () => {
  it('names the hemispheres and uses the page language', () => {
    // A no-break space before each letter; a plain one after the comma.
    const coords = (text: string) => text.replaceAll('° ', '°\u00a0')
    expect(formatCoordinates(50.06, 19.94, 'pl')).toBe(coords('50,06° N, 19,94° E'))
    expect(formatCoordinates(-33.87, -70.6, 'en')).toBe(coords('33.87° S, 70.6° W'))
    expect(formatCoordinates(0, -0.004, 'en')).toBe(coords('0° N, 0° E'))
  })
})

describe('formatTemperatureDelta', () => {
  it.each([
    [5.7, 'c', 'pl', '+5,7 °C'],
    [-2.6, 'c', 'en', '-2.6 °C'],
    [0.02, 'c', 'pl', '0 °C'],
    [-0.04, 'c', 'pl', '0 °C'],
    // A difference has no 32° offset: 10 °C apart is 18 °F apart.
    [10, 'f', 'en', '+18 °F']
  ] as const)('%d in %s for %s is %s', (value, unit, locale, expected) => {
    expect(formatTemperatureDelta(value, unit, locale)).toBe(nb(expected))
  })

  it('gives the size of a difference without its sign', () => {
    expect(formatTemperatureDelta(-2.6, 'c', 'pl', { signed: false })).toBe(nb('2,6 °C'))
    expect(formatTemperatureDelta(1.5, 'f', 'en', { signed: false })).toBe(nb('2.7 °F'))
  })

  it('has two decimal places when asked', () => {
    expect(formatTemperatureDelta(0.274, 'c', 'pl', { digits: 2 })).toBe(nb('+0,27 °C'))
    expect(formatTemperatureDelta(-0.004, 'c', 'en', { digits: 2 })).toBe(nb('0 °C'))
  })

  it('shows a dash for a missing value', () => {
    expect(formatTemperatureDelta(null, 'c', 'pl')).toBe('—')
  })
})

describe('formatLevel', () => {
  it('shows whole centimetres, without grouping', () => {
    expect(formatLevel(232, 'pl')).toBe(nb('232 cm'))
    expect(formatLevel(1200, 'en')).toBe(nb('1200 cm'))
    // The zero of a gauge is a mark of its own.
    expect(formatLevel(-12, 'en')).toBe(nb('-12 cm'))
    expect(formatLevel(null, 'pl')).toBe('—')
  })

  it('gives a change its sign', () => {
    expect([18, -18, 0, null].map((cm) => formatLevelChange(cm, 'en'))).toEqual([
      nb('+18 cm'),
      nb('-18 cm'),
      nb('0 cm'),
      '—'
    ])
  })
})

describe('formatDistance', () => {
  it('has a decimal place up to 10 km', () => {
    expect(formatDistance(1.24, 'pl')).toBe(nb('1,2 km'))
    expect(formatDistance(12.6, 'en')).toBe(nb('13 km'))
    expect(formatDistance(null, 'pl')).toBe('—')
  })
})

describe('formatConcentration', () => {
  it.each([
    [7.84, 'pl', '7,8 µg/m³'],
    [0, 'en', '0 µg/m³'],
    [10, 'en', '10 µg/m³'],
    [61.24, 'pl', '61 µg/m³']
  ])('%d for %s is %s', (value, locale, expected) => {
    expect(formatConcentration(value, locale)).toBe(nb(expected))
  })

  it('shows a dash for a missing value', () => {
    expect(formatConcentration(null, 'pl')).toBe('—')
  })
})

describe('formatWhole', () => {
  it('rounds, and shows a dash for a missing value', () => {
    expect(formatWhole(35.4, 'pl')).toBe('35')
    expect(formatWhole(null, 'pl')).toBe('—')
  })
})

describe('formatSnow', () => {
  it('shows centimetres with one decimal place', () => {
    expect(formatSnow(12.54, 'pl')).toBe(nb('12,5 cm'))
    expect(formatSnow(null, 'en')).toBe('—')
  })
})

describe('numbers without a unit', () => {
  it('converts a temperature and a wind as the texts with a unit do', () => {
    expect(temperatureNumber(-4.6, 'c', 'pl')).toBe('-5')
    expect(temperatureNumber(8, 'f', 'pl')).toBe('46')
    expect(temperatureNumber(null, 'c', 'pl')).toBe('—')
    expect(windNumber(55, 'kmh', 'pl')).toBe('55')
    expect(windNumber(55, 'ms', 'pl')).toBe('15,3')
    expect(windNumber(55, 'mph', 'en')).toBe('34')
    expect(windNumber(null, 'ms', 'en')).toBe('—')
  })

  it('keeps one decimal place, when there is one', () => {
    expect(formatDecimal(0.1, 'pl')).toBe('0,1')
    expect(formatDecimal(1, 'en')).toBe('1')
    expect(formatDecimal(null, 'en')).toBe('—')
  })
})
