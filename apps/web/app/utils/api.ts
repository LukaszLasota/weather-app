export type ApiFailureKind =
  'rate_limited' | 'unavailable' | 'not_found' | 'invalid' | 'network' | 'unknown'

/** A failed call to our API, sorted into what the page can tell the user. */
export class ApiFailure extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    /** From Retry-After (429, and 503 budget_exhausted); null without one. */
    readonly retryAfterSeconds: number | null = null,
    options?: ErrorOptions
  ) {
    super(kind, options)
    this.name = 'ApiFailure'
  }
}

const TIMEOUT_MS = 10_000

/** Retry-After as whole seconds or an HTTP date; null when absent or unreadable. */
function retryAfter(header: string | null | undefined): number | null {
  if (!header) return null
  if (/^\d+$/.test(header.trim())) return Number(header.trim())
  const at = Date.parse(header)
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000))
}

function kindOf(status: number): ApiFailureKind {
  if (status === 429) return 'rate_limited'
  if (status === 502 || status === 503 || status === 504) return 'unavailable'
  if (status === 404) return 'not_found'
  if (status === 400) return 'invalid'
  return 'unknown'
}

/**
 * GET from our API (same address, `/api/...`). Gives up after 10 s, never
 * retries (each retry may cost a call to the source), and throws ApiFailure.
 * An abort by the caller's `signal` is passed through as it is, so callers
 * can tell "cancelled" from "failed".
 */
export async function apiGet<T>(
  path: string,
  query: Record<string, string | number>,
  signal?: AbortSignal
): Promise<T> {
  // One signal for both the caller and the time limit (AbortSignal.any is
  // too new for the browsers the build supports).
  const controller = new AbortController()
  const onAbort = () => controller.abort(signal?.reason)
  if (signal?.aborted) onAbort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(
    () => controller.abort(new DOMException('Timed out', 'TimeoutError')),
    TIMEOUT_MS
  )
  try {
    // The race settles on abort or time-out even if a fetch ignores its signal.
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
        once: true
      })
    )
    if (controller.signal.aborted) throw controller.signal.reason
    return await Promise.race([
      $fetch<T>(path, { query, signal: controller.signal, retry: 0 }),
      stopped
    ])
  } catch (error) {
    if (signal?.aborted) throw error
    // $fetch's FetchError carries the response; read it by shape, as `ofetch`
    // is Nuxt's dependency, not ours.
    const response = (error as { response?: Response } | null)?.response
    const status = response?.status
    if (status === undefined) throw new ApiFailure('network', null, { cause: error })
    const seconds = retryAfter(response?.headers.get('retry-after'))
    throw new ApiFailure(kindOf(status), seconds, { cause: error })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
