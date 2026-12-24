import { AccountsUnavailableError } from './auth-errors.js'

/** Runs at most so many jobs at once; the others wait in line, up to a limit. */
export class Gate {
  private running = 0
  private readonly waiting: (() => void)[] = []

  constructor(
    private readonly atOnce: number,
    private readonly maxWaiting: number
  ) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.running < this.atOnce) this.running++
    else {
      if (this.waiting.length >= this.maxWaiting) throw new AccountsUnavailableError('busy')
      // Whoever finishes hands its place over, so `running` stays as it is.
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    }
    try {
      return await job()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
  }
}
