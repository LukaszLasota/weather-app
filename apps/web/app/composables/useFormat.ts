import { computed } from 'vue'
import { useSettingsStore } from '~/stores/settings'
import { formatLocalDay, formatLocalTime, placeNow } from '~/utils/local-time'
import {
  formatDegrees,
  formatPercent,
  formatPrecipitation,
  formatPressure,
  formatSnow,
  formatTemperature,
  formatTemperatureDelta,
  formatWind
} from '~/utils/units'

/**
 * Formatters in the page's language (pl-PL, en-GB) and the units the user
 * chose. Each call reads the current settings, so templates update when
 * they change.
 */
export function useFormat() {
  const { locale, localeProperties } = useI18n()
  const settings = useSettingsStore()
  const tag = computed(() => localeProperties.value.language ?? locale.value)

  /** A UTC instant (ISO 8601) as the place's local time; the day too when it is not today. */
  function placeMoment(iso: string, utcOffsetSeconds: number): string {
    const at = new Date(iso)
    if (Number.isNaN(at.getTime())) return '—'
    const local = placeNow(utcOffsetSeconds, at)
    const time = formatLocalTime(local, tag.value)
    if (local.slice(0, 10) === placeNow(utcOffsetSeconds).slice(0, 10)) return time
    return `${formatLocalDay(local, tag.value, 'short')}, ${time}`
  }

  return {
    tag,
    temperature: (celsius: number | null) =>
      formatTemperature(celsius, settings.temperatureUnit, tag.value),
    degrees: (celsius: number | null) =>
      formatDegrees(celsius, settings.temperatureUnit, tag.value),
    temperatureDelta: (celsius: number | null) =>
      formatTemperatureDelta(celsius, settings.temperatureUnit, tag.value),
    /** The size of a difference, for "warmer by 2.6 °C". */
    temperatureDifference: (celsius: number | null) =>
      formatTemperatureDelta(celsius, settings.temperatureUnit, tag.value, false),
    snow: (cm: number | null) => formatSnow(cm, tag.value),
    wind: (kmh: number | null) => formatWind(kmh, settings.windUnit, tag.value),
    precipitation: (mm: number | null) => formatPrecipitation(mm, tag.value),
    pressure: (hpa: number | null) => formatPressure(hpa, tag.value),
    percent: (value: number | null) => formatPercent(value, tag.value),
    time: (local: string | null) => (local ? formatLocalTime(local, tag.value) : '—'),
    day: (local: string, style: 'short' | 'long') => formatLocalDay(local, tag.value, style),
    placeMoment
  }
}
