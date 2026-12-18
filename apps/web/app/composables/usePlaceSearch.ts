import type { Place, PlaceSearchResponse } from '@weatherhub/shared'
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { ApiFailure, apiGet } from '~/utils/api'

export type PlaceSearchStatus = 'idle' | 'loading' | 'done' | 'error'

const DEBOUNCE_MS = 300

/**
 * Letters or digits a query needs before it is sent. The API takes 2, but
 * 2 letters match too much to help and each new query costs a fetch.
 */
export const MIN_LETTERS = 3

/** The API's limit on a query (packages/shared placeSearchQuerySchema). */
export const MAX_QUERY_LENGTH = 100

/** Control characters other than tab, line feed and carriage return (as the API). */
const CONTROL = /(?![\t\n\r])\p{Cc}/u

/**
 * Whether a query is worth sending, by the API's own rules: 2 to 100
 * characters, no control characters, and MIN_LETTERS letters or digits. Anything
 * else would only earn a 400 (and cost a request).
 */
const searchable = (q: string) =>
  q.length <= MAX_QUERY_LENGTH &&
  !CONTROL.test(q) &&
  (q.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MIN_LETTERS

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
    try {
      const body = await apiGet<PlaceSearchResponse>(
        '/api/places/search',
        { q, lang },
        current.signal
      )
      if (current.signal.aborted) return
      // Not our API's answer (an HTML page from a misrouted /api, say).
      if (!Array.isArray(body?.results)) throw new ApiFailure('unknown')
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
      // Loading from the first key, not from the request: the old results no
      // longer match the text, so nothing may offer them meanwhile.
      status.value = 'loading'
      timer = setTimeout(() => void run(q, lang), DEBOUNCE_MS)
    },
    { immediate: true }
  )

  onScopeDispose(cancel)

  return { results, status, failure }
}
