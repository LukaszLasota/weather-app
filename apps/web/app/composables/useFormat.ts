import type { ForecastCurrent } from '@weatherhub/shared'
import { computed } from 'vue'
import { useSettingsStore } from '~/stores/settings'
import { formatLocalDate, formatLocalDay, formatLocalTime, placeNow } from '~/utils/local-time'
import { polishOffsetSeconds } from '~/utils/warnings'
import {
  compassPoint,
  formatConcentration,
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
} from '~/utils/units'

/**
 * Formatters in the page's language (pl-PL, en-GB) and the units the user
 * chose. Each call reads the current settings, so templates update when
 * they change.
 */
export function useFormat() {
  const { t, locale, localeProperties } = useI18n()
  const settings = useSettingsStore()
  const tag = computed(() => localeProperties.value.language ?? locale.value)

  /** A UTC instant (ISO 8601) as the place's local time; the day too when it is not today. */
  function placeMoment(
    iso: string,
    utcOffsetSeconds: number,
    offsetSecondsNow = utcOffsetSeconds
  ): string {
    const at = new Date(iso)
    if (Number.isNaN(at.getTime())) return '—'
    const local = placeNow(utcOffsetSeconds, at)
    const time = formatLocalTime(local, tag.value)
    if (local.slice(0, 10) === placeNow(offsetSecondsNow).slice(0, 10)) return time
    return `${formatLocalDay(local, tag.value, 'short')}, ${time}`
  }

  /** The same in Polish time, for what IMGW says; its offset may have changed since. */
  const polishMoment = (iso: string) =>
    placeMoment(iso, polishOffsetSeconds(iso), polishOffsetSeconds(new Date().toISOString()))

  const wind = (kmh: number | null) => formatWind(kmh, settings.windUnit, tag.value)

  /** "24 km/h from the west"; the direction only with a speed to go with it. */
  function windFrom({ windSpeed, windDirection }: ForecastCurrent): string {
    const point = compassPoint(windDirection)
    const speed = wind(windSpeed)
    return point && windSpeed !== null ? `${speed} ${t(`place.windFrom.${point}`)}` : speed
  }

  return {
    tag,
    temperature: (celsius: number | null) =>
      formatTemperature(celsius, settings.temperatureUnit, tag.value),
    /** For a large number: its unit may go to the next line when text is enlarged. */
    largeTemperature: (celsius: number | null) =>
      formatTemperature(celsius, settings.temperatureUnit, tag.value).replace('\u00a0', ' '),
    degrees: (celsius: number | null) =>
      formatDegrees(celsius, settings.temperatureUnit, tag.value),
    temperatureNumber: (celsius: number | null) =>
      temperatureNumber(celsius, settings.temperatureUnit, tag.value),
    temperatureDelta: (celsius: number | null) =>
      formatTemperatureDelta(celsius, settings.temperatureUnit, tag.value),
    /** The size of a difference, for "warmer by 2.6 °C". */
    temperatureDifference: (celsius: number | null) =>
      formatTemperatureDelta(celsius, settings.temperatureUnit, tag.value, { signed: false }),
    /** A change in ten years: small, and alike in most cities to one decimal place. */
    temperatureTrend: (celsius: number | null) =>
      formatTemperatureDelta(celsius, settings.temperatureUnit, tag.value, { digits: 2 }),
    snow: (cm: number | null) => formatSnow(cm, tag.value),
    level: (cm: number | null) => formatLevel(cm, tag.value),
    levelChange: (cm: number | null) => formatLevelChange(cm, tag.value),
    concentration: (value: number | null) => formatConcentration(value, tag.value),
    decimal: (value: number | null) => formatDecimal(value, tag.value),
    whole: (value: number | null) => formatWhole(value, tag.value),
    distance: (km: number | null) => formatDistance(km, tag.value),
    wind,
    windNumber: (kmh: number | null) => windNumber(kmh, settings.windUnit, tag.value),
    windFrom,
    precipitation: (mm: number | null) => formatPrecipitation(mm, tag.value),
    pressure: (hpa: number | null) => formatPressure(hpa, tag.value),
    percent: (value: number | null) => formatPercent(value, tag.value),
    time: (local: string | null) => (local ? formatLocalTime(local, tag.value) : '—'),
    day: (local: string, style: 'short' | 'medium' | 'long') =>
      formatLocalDay(local, tag.value, style),
    date: (local: string) => formatLocalDate(local, tag.value),
    placeMoment,
    polishMoment
  }
}
