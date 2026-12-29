import type { MeteoWarning, SavedPlace } from '@weatherhub/shared'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EVENT_NAMES, warningMessage } from './push-messages.js'

const ORIGIN = 'https://weather.example'
// Tuesday, 16:40 in Poland.
const NOW = new Date('2026-12-29T15:40:00Z')
const place = (id: number, pl: string, en?: string): SavedPlace => ({
  id,
  names: { pl, en },
  admin1: null,
  country: null,
  latitude: 50,
  longitude: 20
})
const krakow = place(3094802, 'Kraków', 'Krakow')
const mielec = place(768409, 'Mielec')
const wind: MeteoWarning = {
  id: 'Kr1',
  event: 'Silny wiatr',
  level: 1,
  probability: 80,
  from: '2026-12-30T07:00:00.000Z',
  to: '2026-12-30T19:00:00.000Z',
  publishedAt: '2026-12-29T15:00:00.000Z',
  text: 'Wieje.',
  comment: null,
  counties: ['1261']
}
const shown = (...args: Parameters<typeof warningMessage>) => {
  const { title, body } = warningMessage(...args).notification
  return [title, body]
}

describe('warningMessage', () => {
  it('says what, where and when, in Polish', () => {
    expect(warningMessage('pl', ORIGIN, wind, [krakow, mielec], NOW)).toEqual({
      web_push: 8030,
      notification: {
        title: 'Ostrzeżenie 1. stopnia: Silny wiatr',
        body: 'Kraków i Mielec, od śr. 8:00 do 20:00. IMGW-PIB',
        lang: 'pl',
        navigate: `${ORIGIN}/pl/`
      }
    })
  })

  it('and in English, with the name of a place it has', () => {
    expect(warningMessage('en', ORIGIN, wind, [krakow, mielec], NOW).notification).toEqual({
      title: 'Level 1 warning: Strong wind',
      body: 'Krakow and Mielec, from Wed 8:00 until 20:00. IMGW-PIB',
      lang: 'en',
      navigate: `${ORIGIN}/en/`
    })
  })

  it('opens the page of the place when there is only one', () => {
    const { navigate } = warningMessage('pl', ORIGIN, wind, [krakow], NOW).notification
    expect(navigate).toBe(`${ORIGIN}/pl/place/3094802`)
  })

  it('names a day only when it is another one', () => {
    const at = (time: string) => new Date(`2026-12-30T${time}Z`)
    expect(shown('pl', ORIGIN, wind, [krakow], at('06:00:00'))[1]).toBe(
      'Kraków, od 8:00 do 20:00. IMGW-PIB'
    )
    expect(shown('pl', ORIGIN, wind, [krakow], at('08:00:00'))[1]).toBe(
      'Kraków, od teraz do 20:00. IMGW-PIB'
    )
    const night = { ...wind, from: '2026-12-29T15:00:00.000Z', to: '2026-12-30T10:00:00.000Z' }
    expect(shown('pl', ORIGIN, night, [krakow], NOW)[1]).toBe(
      'Kraków, od teraz do śr. 11:00. IMGW-PIB'
    )
    expect(shown('en', ORIGIN, night, [krakow], NOW)[1]).toBe(
      'Krakow, from now until Wed 11:00. IMGW-PIB'
    )
    const twoDays = { ...wind, to: '2026-12-31T05:30:00.000Z' }
    expect(shown('pl', ORIGIN, twoDays, [krakow], NOW)[1]).toBe(
      'Kraków, od śr. 8:00 do czw. 6:30. IMGW-PIB'
    )
  })

  it('counts the places when there are many', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => place(i + 1, `M${i + 1}`))
    const places = (lang: 'pl' | 'en', count: number) =>
      shown(lang, ORIGIN, wind, many(count), NOW)[1]!.split(lang === 'pl' ? ', od' : ', from')[0]
    expect(places('pl', 4)).toBe('M1, M2, M3 i M4')
    expect(places('pl', 5)).toBe('M1, M2, M3 i 2 inne')
    expect(places('pl', 8)).toBe('M1, M2, M3 i 5 innych')
    expect(places('en', 5)).toBe('M1, M2, M3 and 2 others')
  })

  it('keeps an event it cannot translate in Polish', () => {
    const [title] = shown('en', ORIGIN, { ...wind, event: 'Trąba powietrzna' }, [krakow], NOW)
    expect(title).toBe('Level 1 warning: Trąba powietrzna')
  })
})

it('names events in English as the pages do', () => {
  const file = new URL('../../../web/i18n/locales/en.json', import.meta.url)
  const pages = JSON.parse(readFileSync(file, 'utf8')) as { warnings: { event: object } }
  expect(pages.warnings.event).toMatchObject(EVENT_NAMES)
})
