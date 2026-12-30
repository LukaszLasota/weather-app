import type { ClimateResponse } from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ApiFailure, apiGet, asFailure } from '~/utils/api'
import { fromToday, isClimate } from '~/utils/climate'
import { DATA_REFRESH_MS, DATA_RETRIES, DATA_RETRY_MS } from './useApiData'
import type { Coordinates } from './useForecast'
import { useAskAgain } from './useOnline'
import { useTicks } from './useTicks'

export type ClimateStatus = 'loading' | 'ready' | 'error'

/** How often to ask again while the ERA5 normals are being prepared. */
export const CLIMATE_POLL_MS = 15_000
/** Asking again stops after this long (the API gives a cell 5 minutes at most). */
export const CLIMATE_POLL_LIMIT_MS = 6 * 60_000

/** Whether the answer will change by itself soon: normals queued, or a stand-in for them. */
export const isPending = (climate: ClimateResponse) =>
  climate.normals.status === 'preparing' ||
  (climate.normals.status === 'ready' && climate.normals.pending)

/** How often a page that refreshes asks again: the API keeps the days for an hour. */
export const CLIMATE_REFRESH_MS = 3_600_000
/** The days are shown no longer than the API itself would give them (docs/api.md). */
const HOLDS_MS = 48 * 3_600_000
const DAY_MS = 24 * 3_600_000

/** `new`: for a point, from nothing; `poll`: for its normals; `refresh`: for newer days. */
type Look = 'new' | 'poll' | 'refresh'

/**
 * The climate of a point (recent days, the week ahead and the 1991–2020
 * normals). Asks after the component is mounted and when the point changes.
 * While the normals are prepared it asks again every 15 s, keeping the
 * answer on screen, also after a failed look. After 6 minutes it stops and
 * says so (`stalled`), so the page can offer to ask again. A limit
 * (`unavailable` with its time) is not asked about again by itself. Days that
 * are old are: the API gets newer ones meanwhile, so it asks again in a minute,
 * three times at most, also after a failure.
 *
 * With `refresh`, for a page left open, it also asks every hour and at the
 * place's midnight, when a limit ends, and by itself after a failure, but
 * only while the page is seen.
 */
export function useClimate(point: () => Coordinates | null, { refresh = false } = {}) {
  const climate = shallowRef<ClimateResponse | null>(null)
  const status = ref<ClimateStatus>('loading')
  const failure = shallowRef<ApiFailure | null>(null)
  /** Why the last look failed: what is shown is from one before. */
  const missed = shallowRef<ApiFailure | null>(null)
  /** The normals were still pending when asking again stopped. */
  const stalled = ref(false)
  let controller: AbortController | undefined
  let asking = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let startedAt = 0
  let active = true
  /** When to refresh, and how long that is from when it was planned; null: not planned. */
  let next: { at: number; wait: number } | null = null
  let misses = 0
  /** Answers with old days in a row, without the looks for the normals. */
  let olds = 0

  const holds = () =>
    climate.value !== null && Date.parse(climate.value.meta.recentFetchedAt) + HOLDS_MS > Date.now()

  function stop() {
    controller?.abort()
    clearTimeout(timer)
    next = null
  }

  function giveUp() {
    climate.value = null
    failure.value = missed.value
    status.value = 'error'
  }

  function plan(wait: number, asks = refresh) {
    if (asks) next = { at: Date.now() + wait, wait }
  }

  /** After an answer that will not change by itself: in an hour, or sooner when its days or its limit end, or are old. */
  function planNewer({ normals, location }: ClimateResponse) {
    if (olds > 0 && olds <= DATA_RETRIES) return plan(DATA_RETRY_MS, true)
    const intoDay = (Date.now() + location.utcOffsetSeconds * 1000) % DAY_MS
    const limit =
      normals.status === 'unavailable' ? Date.parse(normals.retryAt) - Date.now() : Infinity
    const usual = olds > 0 ? DATA_REFRESH_MS : CLIMATE_REFRESH_MS
    plan(Math.min(usual, DAY_MS - intoDay, Math.max(limit, DATA_RETRY_MS)))
  }

  /** Asks for the normals again in 15 s, or gives up once the time for it has passed. */
  function later() {
    const refused = (missed.value?.retryAfterSeconds ?? 0) * 1000
    if (Date.now() - startedAt < CLIMATE_POLL_LIMIT_MS) {
      timer = setTimeout(() => void ask('poll'), Math.max(CLIMATE_POLL_MS, refused))
    } else {
      stalled.value = true
      plan(Math.max(DATA_REFRESH_MS, refused))
    }
  }

  async function ask(look: Look) {
    stop()
    const target = point()
    const current = new AbortController()
    controller = current
    if (look === 'new') {
      climate.value = null
      failure.value = null
      missed.value = null
      status.value = 'loading'
      stalled.value = false
      misses = 0
    }
    // Normals that took too long already get one look at a time.
    if (look !== 'poll' && !stalled.value) startedAt = Date.now()
    if (!target) return
    asking = true
    try {
      const body = await apiGet<unknown>(
        '/api/climate',
        { lat: target.latitude, lon: target.longitude },
        current.signal
      )
      if (current.signal.aborted || !active) return
      if (!isClimate(body)) throw new ApiFailure('unknown')
      climate.value = body
      status.value = 'ready'
      failure.value = null
      missed.value = null
      misses = 0
      if (!body.meta.stale) olds = 0
      else olds = look === 'poll' ? Math.max(olds, 1) : olds + 1
      again.reset()
      if (isPending(body)) return later()
      stalled.value = false
      planNewer(body)
    } catch (error) {
      if (current.signal.aborted || !active) return
      const why = asFailure(error)
      missed.value = why
      // A failed second look leaves the first answer on screen and tries again.
      if (look === 'poll' && climate.value) return later()
      // Without a connection what the browser kept is better than nothing, but
      // not a word that the normals are on their way.
      if (climate.value === null && isClimate(why.kept) && why.kept.normals.status === 'ready')
        climate.value = fromToday(why.kept)
      if (holds()) {
        status.value = 'ready'
        if (!refresh && why.kept !== null) again.soon()
      } else giveUp()
      misses++
      const soon = misses <= DATA_RETRIES
      const wait = soon ? DATA_RETRY_MS : DATA_REFRESH_MS
      plan(Math.max(wait, (why.retryAfterSeconds ?? 0) * 1000), refresh || (olds > 0 && soon))
    } finally {
      if (controller === current) asking = false
    }
  }

  /** For another point, or when someone asks for it. */
  function startAnew() {
    olds = 0
    void ask('new')
  }

  const again = useAskAgain(() => {
    if (!asking && missed.value?.kind === 'network') void ask(climate.value ? 'refresh' : 'new')
  })
  useTicks(() => {
    if (document.hidden || asking) return
    const expired = climate.value !== null && !holds()
    const wait = next ? next.at - Date.now() : Infinity
    // Longer than planned: the clock was set back meanwhile.
    if (next && (wait <= 0 || wait > next.wait)) {
      // Days past their time make room for new ones; a failure stays until there is an answer.
      void ask(expired ? 'new' : 'refresh')
      // They stopped holding, and nothing newer comes before the next look, if there is one.
    } else if (expired && missed.value) giveUp()
  })
  onMounted(() => {
    void ask('new')
    watch(
      () => {
        const target = point()
        return target ? `${target.latitude},${target.longitude}` : ''
      },
      () => {
        again.reset()
        startAnew()
      }
    )
  })
  onScopeDispose(() => {
    active = false
    stop()
  })

  return {
    climate,
    status,
    /** There may be newer days that could not be had. */
    stale: computed(
      () => climate.value !== null && (missed.value !== null || climate.value.meta.stale)
    ),
    failure,
    stalled,
    retry: startAnew
  }
}
