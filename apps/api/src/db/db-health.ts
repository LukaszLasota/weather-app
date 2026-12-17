import { Logger } from '@nestjs/common'
import { errorCode } from './error-code.js'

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
              failure =
                errorCode(error) ??
                (error instanceof Error ? error.constructor.name : 'unknown error')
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
