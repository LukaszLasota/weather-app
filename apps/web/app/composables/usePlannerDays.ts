import type { AirResponse, ForecastResponse } from '@weatherhub/shared'
import { computed, ref, shallowRef, watch } from 'vue'
import { placeNow } from '~/utils/local-time'
import { dayToPlan, plannerDays } from '~/utils/planner'
import type { DataStatus } from './useApiData'
import { useTimed } from './useTicks'

/**
 * The hours to come of a forecast for the planner, and the day it is about
 * before anyone picks one. Both null while something is still on its way; no
 * days when all hours are over. The smog changes the ratings, so they wait
 * for it, but only once: while it is asked for again, what it said before stays.
 */
export function usePlannerDays(
  forecast: () => ForecastResponse | null,
  air: () => AirResponse | null,
  airStatus: () => DataStatus
) {
  /** The smog is there, or cannot be had. */
  const settled = ref(false)
  const smog = shallowRef<AirResponse | null>(null)
  watch(
    [() => forecast() === null, air, airStatus] as const,
    ([isGone, latest, status]) => {
      const isKnown = status === 'ready' || status === 'error'
      // Without a forecast it may be for another place next.
      if (isGone || isKnown) smog.value = isKnown ? latest : null
      if (isGone || isKnown) settled.value = isKnown
    },
    { immediate: true }
  )
  const plan = useTimed((now) => {
    const known = forecast()
    if (!known || !settled.value) return null
    const days = plannerDays(known, smog.value, now)
    return { days, next: dayToPlan(days, placeNow(known.location.utcOffsetSeconds, now)) }
  })
  return {
    days: computed(() => plan.value?.days ?? null),
    next: computed(() => plan.value?.next ?? null)
  }
}
