import { SourceError } from './source-error.js'

/**
 * The JSON body of a 2xx answer from `source`, in `timeoutMs` at most, body
 * included. Anything else is a SourceError.
 */
export async function fetchJson(
  source: string,
  url: string | URL,
  timeoutMs: number,
  fetchFn: typeof fetch = fetch
): Promise<unknown> {
  const signal = AbortSignal.timeout(timeoutMs)
  let response: Response
  try {
    response = await fetchFn(url, { signal, headers: { accept: 'application/json' } })
  } catch (err) {
    throw new SourceError(source, 'unavailable', undefined, { cause: err })
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    // 429 passes with time, like a server error.
    const passing = response.status >= 500 || response.status === 429
    throw new SourceError(source, passing ? 'unavailable' : 'bad_response', response.status)
  }
  try {
    return await response.json()
  } catch (err) {
    // The time limit can cut the body off; that is the source being slow.
    throw signal.aborted
      ? new SourceError(source, 'unavailable', undefined, { cause: err })
      : new SourceError(source, 'bad_response', response.status, { cause: err })
  }
}
