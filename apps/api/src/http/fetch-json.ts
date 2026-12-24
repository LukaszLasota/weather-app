import { readBody } from './read-body.js'
import { SourceError } from './source-error.js'

/** Well above what the sources send (half a megabyte at most), well under our memory. */
export const MAX_BODY_BYTES = 4_000_000

/**
 * The JSON body of a 2xx answer from `source`, in `timeoutMs` at most, body
 * included. Anything else, also a body over MAX_BODY_BYTES, is a SourceError.
 * JSON-LD is JSON too, and all that GIOŚ gives: asked for JSON alone it
 * answers 406.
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
    response = await fetchFn(url, {
      signal,
      headers: { accept: 'application/json, application/ld+json' }
    })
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
    return JSON.parse(new TextDecoder().decode(await readBody(response, MAX_BODY_BYTES))) as unknown
  } catch (err) {
    // The time limit can cut the body off; that is the source being slow.
    throw signal.aborted
      ? new SourceError(source, 'unavailable', undefined, { cause: err })
      : new SourceError(source, 'bad_response', response.status, { cause: err })
  }
}
