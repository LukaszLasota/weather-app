import type { AirResponse, ForecastResponse } from '@weatherhub/shared'
import { computed } from 'vue'
import { useTimed } from './useTicks'
import type { DataStatus } from './useApiData'
import { placeNow } from '~/utils/local-time'
import { dayToPlan, plannerDays } from '~/utils/planner'

/** The hours to come of a forecast for the planner, and the day it is about before anyone picks one. */
export function usePlannerDays(
  forecast: () => ForecastResponse | null,
  air: () => AirResponse | null,
  airStatus: () => DataStatus
) {
  /** The smog changes the ratings: they wait until it is there, or cannot be had. */
  const settled = computed(() => airStatus() === 'ready' || airStatus() === 'error')
  /** Null while something is still on its way; empty when all hours are over. */
  const days = useTimed((now) => {
    const known = forecast()
    return known && settled.value ? plannerDays(known, air(), now) : null
  })
  const placeTime = useTimed((now) => placeNow(forecast()?.location.utcOffsetSeconds ?? 0, now))
  const next = computed(() => days.value && dayToPlan(days.value, placeTime.value))
  return { days, next }
}
