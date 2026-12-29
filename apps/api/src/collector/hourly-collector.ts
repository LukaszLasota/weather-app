import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit
} from '@nestjs/common'
import { SourceError } from '../http/source-error.js'
import { AccountsUnavailableError } from '../auth/auth-errors.js'
import { StorageUnavailableError } from '../db/storage-error.js'

/** Something to do about once an hour, whether or not anyone visits. */
export interface HourlyTask {
  /** For the log: "river levels". */
  name: string
  run: () => Promise<void>
  /** At every tick instead: for what cannot wait an hour. */
  often?: true
}
export const HOURLY_TASKS = Symbol('HOURLY_TASKS')

/** How often it looks whether a task is due; a failed one is tried again then. */
export const TICK_MS = 5 * 60_000
/** Soon after a start, which can come at any time of the hour. */
export const FIRST_TICK_MS = 15_000
/** Under an hour, so that a tick a moment early does not make it 65 minutes. */
export const DUE_AFTER_MS = 58 * 60_000

/** What to expect of a source and of the database now and then. */
const EXPECTED = [SourceError, StorageUnavailableError, AccountsUnavailableError]

/** Runs each task when its last success is almost an hour old. In the API's process: no cron line. */
@Injectable()
export class HourlyCollector implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(HourlyCollector.name)
  private readonly doneAt = new Map<HourlyTask, number>()
  private readonly running = new Set<HourlyTask>()
  private firstTick: NodeJS.Timeout | undefined
  private timer: NodeJS.Timeout | undefined

  constructor(@Inject(HOURLY_TASKS) private readonly tasks: readonly HourlyTask[]) {}

  onModuleInit(): void {
    this.firstTick = setTimeout(() => void this.tick(), FIRST_TICK_MS)
    this.timer = setInterval(() => void this.tick(), TICK_MS)
    // The process may exit while waiting for the next tick.
    this.firstTick.unref()
    this.timer.unref()
  }

  onApplicationShutdown(): void {
    clearTimeout(this.firstTick)
    clearInterval(this.timer)
  }

  /** Runs the tasks that are due; failures only go to the log. */
  async tick(): Promise<void> {
    await Promise.all(this.tasks.map((task) => this.runIfDue(task)))
  }

  private async runIfDue(task: HourlyTask): Promise<void> {
    const startedAt = Date.now()
    if (this.running.has(task)) return
    if (!task.often && startedAt - (this.doneAt.get(task) ?? 0) < DUE_AFTER_MS) return
    this.running.add(task)
    try {
      await task.run()
      this.doneAt.set(task, startedAt)
    } catch (error) {
      const message = `Could not collect the ${task.name}`
      if (error instanceof Error && EXPECTED.some((type) => error instanceof type))
        this.logger.warn(`${message}: ${error.message}`)
      // Neither the source nor the database: a bug of ours, so with its stack.
      else this.logger.error(message, error instanceof Error ? error.stack : undefined)
    } finally {
      this.running.delete(task)
    }
  }
}
