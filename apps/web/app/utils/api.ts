import { KEPT_AT } from './kept'

export type ApiFailureKind =
  | 'rate_limited'
  | 'unavailable'
  | 'not_found'
  | 'invalid'
  /** Refused on the way by something else than our API, as the host's firewall. */
  | 'blocked'
  | 'network'
  | 'unknown'

/** A failed call to our API, sorted into what the page can tell the user. */
export class ApiFailure extends Error {
  /** What our API calls it (`not_signed_in`); null for an answer that is not from it. */
  readonly code: string | null
  /** An earlier answer the browser kept, when there is no connection; else null. */
  readonly kept: unknown

  constructor(
    readonly kind: ApiFailureKind,
    /** From Retry-After (429, and 503 budget_exhausted); null without one. */
    readonly retryAfterSeconds: number | null = null,
    {
      code = null,
      kept = null,
      ...options
    }: ErrorOptions & { code?: string | null; kept?: unknown } = {}
  ) {
    super(kind, options)
    this.name = 'ApiFailure'
    this.code = code
    this.kept = kept
  }
}

/** Anything thrown on the way, as a failure the page can explain. */
export const asFailure = (error: unknown): ApiFailure =>
  error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })

/** What `asking` gives; without a connection what the browser kept of it, for answers that do not age. */
export const orKept = <T>(asking: Promise<T>): Promise<T> =>
  asking.catch((error: unknown) => {
    if (error instanceof ApiFailure && error.kept !== null) return error.kept as T
    throw error
  })

const TIMEOUT_MS = 10_000

/** Retry-After as whole seconds or an HTTP date; null when absent or unreadable. */
function retryAfter(header: string | null | undefined): number | null {
  if (!header) return null
  if (/^\d+$/.test(header.trim())) return Number(header.trim())
  const at = Date.parse(header)
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000))
}

/** The `error` that every error of our API carries. */
function codeOf(body: unknown): string | null {
  const code = (body as { error?: unknown } | null | undefined)?.error
  return typeof code === 'string' ? code : null
}

function kindOf(status: number, code: string | null): ApiFailureKind {
  if (status === 429) return 'rate_limited'
  if (status === 502 || status === 503 || status === 504) return 'unavailable'
  if (status === 404) return 'not_found'
  if (code === null && status >= 400 && status < 500) return 'blocked'
  if (status === 400) return 'invalid'
  return 'unknown'
}

interface CallOptions {
  query?: Record<string, string | number>
  body?: object
  signal?: AbortSignal
  /** Goes on when the page is closed; for small bodies only (64 KB). */
  keepalive?: boolean
}

/** GET from our API (same address, `/api/...`). */
export function apiGet<T>(
  path: string,
  query: Record<string, string | number>,
  signal?: AbortSignal
): Promise<T> {
  return call<T>('GET', path, { query, signal })
}

/**
 * A request to our API that changes something, with JSON. After a `network`
 * or `unavailable` failure it may have been done all the same.
 */
export function apiSend<T = void>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: CallOptions = {}
): Promise<T> {
  return call<T>(method, path, options)
}

/**
 * Gives up after 10 s, never retries (each retry may cost a call to the
 * source, or save something twice), and throws ApiFailure. An abort by the
 * caller's `signal` is passed through as it is, so callers can tell
 * "cancelled" from "failed".
 */
async function call<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  { query, body, signal, keepalive }: CallOptions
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
    const answer = await Promise.race([
      $fetch.raw<T>(path, { method, query, body, keepalive, signal: controller.signal, retry: 0 }),
      stopped
    ])
    // The service worker had no connection and gave what it kept. That is a
    // failure all the same, so nobody takes it for news by mistake.
    if (answer.headers.has(KEPT_AT)) throw new ApiFailure('network', null, { kept: answer._data })
    return answer._data as T
  } catch (error) {
    if (signal?.aborted || error instanceof ApiFailure) throw error
    // $fetch's FetchError carries the response; read it by shape, as `ofetch`
    // is Nuxt's dependency, not ours.
    const { response, data } = (error ?? {}) as { response?: Response; data?: unknown }
    const status = response?.status
    if (status === undefined) throw new ApiFailure('network', null, { cause: error })
    const seconds = retryAfter(response?.headers.get('retry-after'))
    const code = codeOf(data)
    throw new ApiFailure(kindOf(status, code), seconds, { cause: error, code })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
