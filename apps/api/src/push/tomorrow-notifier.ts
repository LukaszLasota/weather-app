import { Logger } from '@nestjs/common'
import { type ForecastDay, type SavedPlace, gridKey } from '@weatherhub/shared'
import type { ForecastService } from '../forecast/forecast.service.js'
import { isSourceFailure } from '../http/is-source-failure.js'
import {
  NewPlacesQuota,
  type NewPlacesLimits,
  TooManyNewPlacesError
} from '../http/new-places-quota.js'
import { warsawHour, warsawToUtc, warsawTomorrow } from '../source-data/warsaw-time.js'
import type { PushSetup } from './push-config.js'
import { deliver, toEach } from './push-round.js'
import type { PushSender } from './push-sender.js'
import type { PushStore, Recipient } from './push-store.js'
import { tomorrowMessage } from './tomorrow-message.js'
import { isQuiet } from './warning-news.js'

/** In Poland. From then until the quiet hours: later only what did not work before. */
const FROM_HOUR = 18
/** Until then a message waits for the forecast of every place; later it goes without some. */
const COMPLETE_UNTIL_HOUR = 19
/** An older forecast says too little about tomorrow. */
const OLDEST_MS = 12 * 3_600_000
/** So many in a row, and the source is left alone until the next look. */
const MOST_FAILURES = 3

/**
 * Forecasts loaded only for these messages, for everyone together: at most
 * about a fifth of the day's budget, and a third of a minute's.
 */
export const TOMORROW_LIMITS: NewPlacesLimits = { minute: 50, hour: 500, day: 500 }
export class TomorrowQuota extends NewPlacesQuota {
  constructor(limits: NewPlacesLimits = TOMORROW_LIMITS, clock?: () => number) {
    super(limits, clock)
  }
}
/** The key all people share in the quota. */
const EVERYONE = 'tomorrow'

/** Once an evening tells each device of tomorrow's weather, when it passes a limit someone chose. */
export class TomorrowNotifier {
  private readonly logger = new Logger(TomorrowNotifier.name)
  /** The cells without a forecast at the last look: asked for last, or they could keep out the rest. */
  private failed: ReadonlySet<string> = new Set()

  constructor(
    private readonly setup: PushSetup,
    private readonly store: PushStore,
    private readonly send: PushSender | null,
    private readonly forecasts: Pick<ForecastService, 'daily'>,
    private readonly quota: TomorrowQuota,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async run(): Promise<void> {
    const { setup, send } = this
    const now = this.clock()
    if (setup.state !== 'on' || !send) return
    if (warsawHour(now.getTime()) < FROM_HOUR || isQuiet(now)) return
    const date = warsawTomorrow(now)
    const due = (await this.store.recipients()).filter(
      (one) => one.weatherFor !== date && one.settings?.weather.length && chosen(one).length > 0
    )
    if (due.length === 0) return
    const days = await this.daysAt(due.flatMap(chosen), date)
    const notify = (recipient: Recipient) =>
      this.notify(recipient, days, date, send, setup.config.origin)
    await toEach(due, notify, this.logger)
  }

  /** Gives why the message did not go out, in words for the log. */
  private async notify(
    recipient: Recipient,
    days: ReadonlyMap<string, ForecastDay>,
    date: string,
    send: PushSender,
    origin: string
  ): Promise<string[]> {
    const { id, lang, settings, units } = recipient
    const places = chosen(recipient)
    const known = places.flatMap((place) => {
      const day = days.get(cellOf(place))
      return day ? [{ place, day }] : []
    })
    const now = this.clock()
    // The forecasts, or the devices before this one, may have taken a while.
    if (isQuiet(now)) return []
    const patient = warsawHour(now.getTime()) < COMPLETE_UNTIL_HOUR
    if (known.length === 0 || (patient && known.length < places.length)) return []

    const message = tomorrowMessage(lang, origin, settings!.weather, known, units ?? undefined)
    // There may be something to say of the missing ones yet.
    if (!message && known.length < places.length) return []
    if (!(await this.store.claimWeather(id, date)) || !message) return []
    // After midnight "tomorrow" would be the wrong day.
    const midnight = warsawToUtc(`${date} 00:00:00`)!
    const ttlSeconds = Math.max(1, Math.floor((midnight.getTime() - now.getTime()) / 1000))
    const options = { ttlSeconds, urgency: 'normal' } as const
    const outcome = await deliver(send, this.store, recipient, message, options)
    if (outcome === 'sent' || outcome === 'gone') return []
    await this.store.releaseWeather(id, date)
    return [outcome.failed]
  }

  /** The day at each place, by its grid cell; without those the source did not give. */
  private async daysAt(
    places: readonly SavedPlace[],
    date: string
  ): Promise<Map<string, ForecastDay>> {
    const cells = new Map(places.map((place) => [cellOf(place), place]))
    const days = new Map<string, ForecastDay>()
    const failures: string[] = []
    let inARow = 0
    const failedLast = [...cells].sort(
      ([one], [other]) => Number(this.failed.has(one)) - Number(this.failed.has(other))
    )
    const failed = new Set<string>()
    // One after another: the pages ask the source at the same time.
    for (const [cell, { latitude, longitude }] of failedLast) {
      if (inARow === MOST_FAILURES) break
      try {
        const { daily, fetchedAt } = await this.forecasts.daily(latitude, longitude, () =>
          this.quota.take(EVERYONE)
        )
        const day = daily.find((one) => one.date === date)
        if (day && fetchedAt.getTime() > this.clock().getTime() - OLDEST_MS) {
          days.set(cell, day)
          inARow = 0
          continue
        }
        failures.push('OldForecast')
      } catch (error) {
        if (!isSourceFailure(error) && !(error instanceof TooManyNewPlacesError)) throw error
        failures.push((error as Error).name)
      }
      failed.add(cell)
      inARow++
    }
    this.failed = failed
    if (failures.length > 0) {
      const missing = cells.size - days.size
      const names = [...new Set(failures)].join(', ')
      this.logger.warn(`Tomorrow without ${missing} of ${cells.size} forecast(s): ${names}`)
    }
    return days
  }
}

const cellOf = ({ latitude, longitude }: SavedPlace) => gridKey(latitude, longitude)
const chosen = ({ settings, places }: Recipient) =>
  places.filter(({ id }) => settings?.places.includes(id))
