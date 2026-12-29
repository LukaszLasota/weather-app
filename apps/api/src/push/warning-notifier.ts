import { Logger } from '@nestjs/common'
import { type MeteoWarning, firstPushSettings } from '@weatherhub/shared'
import type { CountiesService } from '../counties/counties.service.js'
import type { WarningsService } from '../warnings/warnings.service.js'
import type { PushSetup } from './push-config.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import { warningMessage } from './push-messages.js'
import type { PushSender } from './push-sender.js'
import type { PushStore, Recipient } from './push-store.js'
import { type PlaceInCounty, QUIET_LEVEL, isQuiet, warningNews } from './warning-news.js'

/** Devices written to at the same time: each may take a push service 10 seconds. */
const AT_ONCE = 4
/** A phone that is off for longer hears of a warning from the page. */
const MOST_TTL_SECONDS = 24 * 60 * 60

/** Sends each device the warnings of IMGW that are news to it. */
export class WarningNotifier {
  private readonly logger = new Logger(WarningNotifier.name)

  constructor(
    private readonly setup: PushSetup,
    private readonly store: PushStore,
    private readonly send: PushSender | null,
    private readonly warnings: Pick<WarningsService, 'weather'>,
    private readonly counties: Pick<CountiesService, 'at'>,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async run(): Promise<void> {
    const { setup, send } = this
    if (setup.state !== 'on' || !send) return
    const recipients = await this.store.recipients()
    // IMGW is not asked when there is nobody to tell.
    if (!recipients.some(({ settings }) => settings?.warnings !== null)) return
    const all = await this.warnings.weather()
    const now = this.clock()
    const warnings = isQuiet(now) ? all?.filter(({ level }) => level >= QUIET_LEVEL) : all
    if (!warnings?.length) return

    const failures = new Map<string, number>()
    // One list for all the workers: each takes the next device from it.
    const waiting = recipients.values()
    const work = async () => {
      for (const recipient of waiting)
        for (const why of await this.notify(recipient, warnings, send, setup.config.origin))
          failures.set(why, (failures.get(why) ?? 0) + 1)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, work))
    for (const [why, count] of failures)
      this.logger.warn(`Could not send ${count} notification(s), will try again: ${why}`)
  }

  /** Gives why messages did not go out, in words for the log. */
  private async notify(
    recipient: Recipient,
    warnings: readonly MeteoWarning[],
    send: PushSender,
    origin: string
  ): Promise<string[]> {
    const { id, lang, target, told } = recipient
    const settings = recipient.settings ?? firstPushSettings(recipient.places)
    const lowest = settings.warnings
    if (lowest === null) return []
    const wanted = warnings.filter(({ level }) => level >= lowest)
    const places = recipient.places
      .filter((place) => settings.places.includes(place.id))
      .flatMap((place): PlaceInCounty[] => {
        const county = this.counties.at(place.latitude, place.longitude)
        return county ? [{ place, county: county.code }] : []
      })
    // Mostly there is no news, and then nothing to lock.
    if (warningNews(wanted, places, told, this.clock()).news.length === 0) return []
    const claimed = await this.store.tell(id, (now) =>
      warningNews(wanted, places, now, this.clock())
    )

    const failures: string[] = []
    for (const { id: messageId, warning, places } of claimed?.news ?? []) {
      const now = this.clock()
      const message = warningMessage(lang, origin, warning, places, now)
      const left = Math.ceil((Date.parse(warning.to) - now.getTime()) / 1000)
      const ttlSeconds = Math.min(Math.max(left, 1), MOST_TTL_SECONDS)
      try {
        await send(target, message, { ttlSeconds, urgency: 'high' })
      } catch (error) {
        if (error instanceof PushGoneError) {
          await this.store.drop(id)
          return failures
        }
        if (!(error instanceof PushFailedError)) throw error
        failures.push(`${error.service} ${error.why}`)
        continue
      }
      await this.store.tell(id, (told) => ({
        told: told.map((one) => (one.id === messageId ? { ...one, sent: true } : one))
      }))
    }
    return failures
  }
}
