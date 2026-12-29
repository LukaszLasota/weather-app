import {
  type Language,
  type MeteoWarning,
  type PushMessage,
  type SavedPlace,
  type WarningEvent,
  warningEvent
} from '@weatherhub/shared'

export const message = (
  lang: Language,
  navigate: string,
  text: { title: string; body: string }
): PushMessage => ({ web_push: 8030, notification: { ...text, lang, navigate } })

const TEST = {
  pl: { title: 'Powiadomienia działają', body: 'To próba wysłana ze strony twojego konta.' },
  en: { title: 'Notifications work', body: 'This is the test you sent from your account page.' }
}

/** The notification people send themselves to see whether it gets through. */
export const testMessage = (lang: Language, origin: string): PushMessage =>
  message(lang, `${origin}/${lang}/account/`, TEST[lang])

/** The events of the weather warnings in English, as on the pages (`warnings.event` there). */
export const EVENT_NAMES: Record<
  Exclude<WarningEvent, 'rise' | 'overWarning' | 'overAlarm' | 'drought'>,
  string
> = {
  wind: 'Strong wind',
  storms: 'Thunderstorms',
  hail: 'Thunderstorms with hail',
  stormRain: 'Heavy rain with thunderstorms',
  rain: 'Heavy rain',
  heavySnow: 'Heavy snow',
  snow: 'Snow',
  blowingSnow: 'Drifting and blowing snow',
  freezingRain: 'Freezing rain',
  ice: 'Icy surfaces',
  fog: 'Dense fog',
  rimeFog: 'Dense fog with rime',
  heat: 'Heat',
  severeCold: 'Severe cold',
  frost: 'Frost',
  thaw: 'Thaw'
}

/** A warning of IMGW for some places; a tap opens the page of the place, or the list of them. */
export function warningMessage(
  lang: Language,
  origin: string,
  { event, level, from, to }: MeteoWarning,
  places: readonly SavedPlace[],
  now: Date
): PushMessage {
  const inForce = Date.parse(from) <= now.getTime()
  const start = inForce ? now : new Date(from)
  const since = inForce ? null : moment(lang, start, now)
  const until = moment(lang, new Date(to), start)
  const where = placeNames(lang, places)
  const text =
    lang === 'pl'
      ? {
          title: `Ostrzeżenie ${level}. stopnia: ${event}`,
          body: `${where}, od ${since ?? 'teraz'} do ${until}. IMGW-PIB`
        }
      : {
          title: `Level ${level} warning: ${inEnglish(event)}`,
          body: `${where}, from ${since ?? 'now'} until ${until}. IMGW-PIB`
        }
  const [only, ...others] = places
  const page = only && others.length === 0 ? `place/${only.id}` : ''
  return message(lang, `${origin}/${lang}/${page}`, text)
}

const inEnglish = (event: string) =>
  (EVENT_NAMES as Partial<Record<string, string>>)[warningEvent(event) ?? ''] ?? event

/** How many places are named before the rest is only counted. */
const MOST_NAMES = 4

export const placeName = (lang: Language, { names }: SavedPlace) =>
  names[lang] ?? names.pl ?? names.en ?? ''

/** "Kraków i Mielec", "Kraków, Mielec, Zakopane i 2 inne". */
export function placeNames(lang: Language, places: readonly SavedPlace[]): string {
  const names = places.map((place) => placeName(lang, place))
  if (names.length > MOST_NAMES) {
    const rest = names.splice(MOST_NAMES - 1).length
    // Never one: a name takes no more room than its count.
    const few = new Intl.PluralRules('pl').select(rest) === 'few'
    names.push(lang === 'pl' ? `${rest} ${few ? 'inne' : 'innych'}` : `${rest} others`)
  }
  return inOneList(lang, names)
}

const tag = (lang: Language) => (lang === 'pl' ? 'pl-PL' : 'en-GB')
export const inOneList = (lang: Language, items: readonly string[]) =>
  new Intl.ListFormat(tag(lang), { type: 'conjunction' }).format(items)
const POLAND = { timeZone: 'Europe/Warsaw' } as const

/** The time on Polish clocks: "8:00", or "śr. 8:00" when that is not the day of `than`. */
function moment(lang: Language, at: Date, than: Date): string {
  const format = (options: Intl.DateTimeFormatOptions, date = at) =>
    new Intl.DateTimeFormat(tag(lang), { ...POLAND, ...options }).format(date)
  // Without the zero in front, which en-GB keeps.
  const time = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(/^0/, '')
  const sameDay = format({ dateStyle: 'short' }) === format({ dateStyle: 'short' }, than)
  return sameDay ? time : `${format({ weekday: 'short' })} ${time}`
}
