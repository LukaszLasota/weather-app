import type { Place, PlaceSearchResponse } from '@weatherhub/shared'
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'

export type PlaceSearchStatus = 'idle' | 'loading' | 'done' | 'error'

const DEBOUNCE_MS = 300

/**
 * Whether a query is worth sending: 2 letters or digits at least, as the API
 * requires (punctuation or invisible characters alone would only earn a 400).
 */
const searchable = (q: string) => (q.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2

/**
 * Place suggestions for a text box: waits 300 ms after the last change, and
 * each new query aborts the one before, so an older answer never replaces a
 * newer one.
 */
export function usePlaceSearch(query: Ref<string>, locale: Ref<'pl' | 'en'>) {
  const results = shallowRef<Place[]>([])
  const status = ref<PlaceSearchStatus>('idle')
  const failure = shallowRef<ApiFailure | null>(null)

  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined

  function cancel() {
    clearTimeout(timer)
    controller?.abort()
    controller = undefined
  }

  async function run(q: string, lang: 'pl' | 'en') {
    const current = new AbortController()
    controller = current
    status.value = 'loading'
    try {
      const body = await apiGet<PlaceSearchResponse>(
        '/api/places/search',
        { q, lang },
        current.signal
      )
      if (current.signal.aborted) return
      results.value = body.results
      failure.value = null
      status.value = 'done'
    } catch (error) {
      if (current.signal.aborted) return
      results.value = []
      failure.value =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })
      status.value = 'error'
    }
  }

  watch(
    [query, locale],
    ([text, lang]) => {
      cancel()
      const q = text.trim()
      if (!searchable(q)) {
        results.value = []
        failure.value = null
        status.value = 'idle'
        return
      }
      timer = setTimeout(() => void run(q, lang), DEBOUNCE_MS)
    },
    { immediate: true }
  )

  onScopeDispose(cancel)

  return { results, status, failure }
}
