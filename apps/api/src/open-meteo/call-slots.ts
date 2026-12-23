/** No slot came free in time: the call was not made. */
export class NoSlotError extends Error {
  constructor() {
    super('No free slot for the call')
    this.name = 'NoSlotError'
  }
}

/** Runs at most `size` calls at a time; the others wait in the order they came. */
export class CallSlots {
  private running = 0
  private readonly waiting: (() => void)[] = []

  constructor(
    private readonly size: number,
    private readonly maxWaitMs: number
  ) {}

  /**
   * Runs `call` once a slot is free and settles as it does. Rejects with a
   * NoSlotError, without running it, when none came free in `maxWaitMs`.
   */
  async run<T>(call: () => Promise<T>): Promise<T> {
    await this.take()
    try {
      return await call()
    } finally {
      this.giveBack()
    }
  }

  private take(): Promise<void> {
    if (this.running < this.size) {
      this.running++
      return Promise.resolve()
    }
    return new Promise((resolve, reject) => {
      const start = () => {
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(start), 1)
        reject(new NoSlotError())
      }, this.maxWaitMs)
      this.waiting.push(start)
    })
  }

  /** The slot goes straight to the first call waiting, so no newer one can take it. */
  private giveBack(): void {
    const next = this.waiting.shift()
    if (next) next()
    else this.running--
  }
}
