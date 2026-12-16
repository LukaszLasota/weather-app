import { Logger } from '@nestjs/common'

/**
 * Database health probe: runs a trivial query and reports whether it
 * finished in time. Never throws. Logs when the state changes, with the
 * error code only (never the connection URL).
 */
export class DbHealth {
  private readonly logger = new Logger(DbHealth.name)
  private lastUp: boolean | undefined
  private inFlight: Promise<boolean> | undefined

  constructor(
    private readonly execute: () => Promise<unknown>,
    private readonly timeoutMs = 2000
  ) {}

  /** Concurrent callers share one probe, so a burst of requests runs one query. */
  check(): Promise<boolean> {
    this.inFlight ??= this.probe().finally(() => {
      this.inFlight = undefined
    })
    return this.inFlight
  }

  private async probe(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined
    let failure = `no answer within ${this.timeoutMs} ms`
    const timedOut = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), this.timeoutMs)
    })
    try {
      const up = await Promise.race([
        // Promise.resolve().then also turns a synchronous throw into "down".
        Promise.resolve()
          .then(() => this.execute())
          .then(
            () => true,
            (error: unknown) => {
              failure = errorCode(error)
              return false
            }
          ),
        timedOut
      ])
      this.report(up, failure)
      return up
    } finally {
      clearTimeout(timer)
    }
  }

  private report(up: boolean, failure: string): void {
    if (up === this.lastUp) return
    if (up) {
      if (this.lastUp === false) this.logger.log('Database is up again')
    } else {
      this.logger.warn(`Database is down: ${failure}`)
    }
    this.lastUp = up
  }
}

/**
 * mysql2 and Node errors carry a code such as ECONNREFUSED or
 * ER_ACCESS_DENIED_ERROR. Drizzle wraps them (DrizzleQueryError), so the code
 * is looked up along the `cause` chain.
 */
function errorCode(error: unknown): string {
  let current: unknown = error
  for (let depth = 0; current instanceof Error && depth < 5; depth++) {
    const code = (current as Error & { code?: unknown }).code
    if (typeof code === 'string') return code
    current = current.cause
  }
  return error instanceof Error ? error.constructor.name : 'unknown error'
}
