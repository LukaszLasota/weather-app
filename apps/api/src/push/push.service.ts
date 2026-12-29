import { BadRequestException, Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import type {
  Language,
  PushSettings,
  PushSettingsChange,
  PushState,
  PushTarget
} from '@weatherhub/shared'
import { ECDH } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { AttemptLimiter, TooManyAttemptsError } from '../auth/attempt-limiter.js'
import type { PushSetup } from './push-config.js'
import { PushGoneError, PushOffError, PushUnavailableError } from './push-errors.js'
import { testMessage } from './push-messages.js'
import type { PushSender } from './push-sender.js'
import { pushServiceOf } from './push-services.js'
import type { PushSettingsStore } from './push-settings-store.js'
import type { PushStore, StoredTarget } from './push-store.js'

/** Time to close the app and lock the phone before a test comes. */
export const TEST_DELAY_MS = 10_000
/** A test that comes much later tells nothing. */
const TEST_TTL_SECONDS = 5 * 60
/** Each holds a connection of the host all the while. */
const MOST_TESTS_AT_ONCE = 10

/** Turns notifications on and off for one device, and sends it a test. */
@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name)
  /** By account: tests sent. */
  private readonly tests = new AttemptLimiter({ minute: 5, hour: 30 })
  /** Tests that wait or are being sent now, for everyone. */
  private underWay = 0

  constructor(
    private readonly setup: PushSetup,
    private readonly store: PushStore,
    private readonly settings: PushSettingsStore,
    private readonly send: PushSender | null,
    private readonly testDelayMs = TEST_DELAY_MS
  ) {}

  onModuleInit(): void {
    if (this.setup.state !== 'misconfigured') return
    for (const problem of this.setup.problems)
      this.logger.error(`Notifications are off: ${problem}`)
  }

  async state(userId: string, sessionId: string): Promise<PushState> {
    if (this.setup.state !== 'on')
      return { publicKey: null, on: false, elsewhere: false, settings: null }
    const { publicKey } = this.setup.config
    const [target, elsewhere, settings] = await Promise.all([
      this.store.of(sessionId),
      this.store.elsewhere(userId, sessionId),
      this.settings.of(userId)
    ])
    return { publicKey, on: target !== null, elsewhere, settings }
  }

  async choose(userId: string, change: PushSettingsChange): Promise<PushSettings> {
    if (this.setup.state !== 'on') throw new PushUnavailableError()
    return this.settings.save(userId, change)
  }

  async turnOn(
    userId: string,
    sessionId: string,
    lang: Language,
    target: PushTarget
  ): Promise<void> {
    this.check(target)
    await this.settings.start(userId)
    await this.store.save(userId, sessionId, lang, target)
  }

  /**
   * See PushStore.resume. While the site sends none, or to an address made
   * with another key of ours, there is nothing to go on: only what someone
   * else had there ends, in case it could be sent to again.
   */
  async resume(
    userId: string,
    sessionId: string,
    publicKey: string,
    target: PushTarget
  ): Promise<void> {
    if (this.setup.state !== 'on' || this.setup.config.publicKey !== publicKey)
      return this.store.endOthers(userId, target)
    this.check(target)
    await this.store.resume(userId, sessionId, target)
  }

  /** For a browser that changes its address by itself, also when nobody is signed in to it. */
  async move(before: string, target: PushTarget): Promise<void> {
    // Unknown services are not logged for just anyone: that could fill the log.
    this.check(target, { log: false })
    await this.store.move(before, target)
  }

  /** Works also while the site sends none, so that nobody has to wait with it. */
  async turnOff(sessionId: string): Promise<void> {
    await this.store.remove(sessionId)
  }

  /**
   * Sends this device a test, after a while. The answer waits for it, to say
   * how it went to a page that is still open; when the page is closed
   * meanwhile, which is the point of the wait, the test goes out all the same.
   */
  async sendTest(userId: string, sessionId: string): Promise<void> {
    const { setup, send } = this
    if (setup.state !== 'on' || !send) throw new PushUnavailableError()
    if (this.underWay >= MOST_TESTS_AT_ONCE)
      throw new TooManyAttemptsError(new Date(Date.now() + this.testDelayMs))
    this.tests.take(userId)
    this.underWay++
    try {
      await this.required(sessionId)
      await wait(this.testDelayMs)
      // Once more: someone may have turned them off or signed out.
      const device = await this.required(sessionId)
      const message = testMessage(device.lang, setup.config.origin)
      try {
        await send(device.target, message, { ttlSeconds: TEST_TTL_SECONDS, urgency: 'high' })
      } catch (error) {
        if (!(error instanceof PushGoneError)) throw error
        await this.store.drop(device)
        throw new PushOffError()
      }
    } finally {
      this.underWay--
    }
  }

  private check(target: PushTarget, { log } = { log: true }): void {
    if (this.setup.state !== 'on') throw new PushUnavailableError()
    if (!pushServiceOf(target.endpoint)) {
      // A browser may have moved to another host: then the list needs it.
      const { hostname } = new URL(target.endpoint)
      if (log) this.logger.warn(`Unknown push service: ${hostname.slice(0, 100)}`)
      throw new BadRequestException('Unknown push service')
    }
    if (!isKey(target.keys.p256dh)) throw new BadRequestException('Invalid key')
  }

  private async required(sessionId: string): Promise<StoredTarget> {
    const stored = await this.store.of(sessionId)
    if (!stored) throw new PushOffError()
    return stored
  }
}

/** Whether it is a point of the curve; the schema has checked only how it is written. */
function isKey(p256dh: string): boolean {
  try {
    ECDH.convertKey(p256dh, 'prime256v1', 'base64url')
    return true
  } catch {
    return false
  }
}
