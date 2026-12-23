/**
 * A source of data failed. `unavailable`: network error, time limit, 429 or
 * 5xx (worth trying later). `bad_response`: another status, or a body that is not
 * what we expect.
 */
export class SourceError extends Error {
  constructor(
    /** The source's name, for logs: "IMGW". */
    readonly source: string,
    readonly kind: 'unavailable' | 'bad_response',
    /** The HTTP status, when the source answered. Safe to log (no user data). */
    readonly status?: number,
    options?: { cause?: unknown }
  ) {
    super(
      `${source} ${kind === 'unavailable' ? 'unavailable' : 'sent a bad response'}` +
        (status ? ` (HTTP ${status})` : ''),
      options
    )
    this.name = 'SourceError'
  }
}
