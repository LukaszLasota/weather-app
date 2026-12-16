/**
 * Database health probe: runs a trivial query and reports whether it
 * finished in time. Never throws.
 */
export class DbHealth {
  constructor(
    private readonly execute: () => Promise<unknown>,
    private readonly timeoutMs = 2000
  ) {}

  async check(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined
    const timedOut = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), this.timeoutMs)
    })
    try {
      return await Promise.race([
        this.execute().then(
          () => true,
          () => false
        ),
        timedOut
      ])
    } finally {
      clearTimeout(timer)
    }
  }
}
