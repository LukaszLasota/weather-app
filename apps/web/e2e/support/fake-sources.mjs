// Loaded into the API with `node --import` for the end-to-end tests: the real
// API, database and HTTP stack, with `fetch` answering for Open-Meteo and
// NASA POWER instead of the network. Forecasts are the recorded Kraków
// responses moved to today; climate series are made up but plausible (a
// seasonal curve, the recent days a little warmer than the normal).
import { readFileSync } from 'node:fs'

const FIXTURES = new URL('../../../api/src/open-meteo/__fixtures__/', import.meta.url)
const fixture = (name) => readFileSync(new URL(`${name}.json`, FIXTURES), 'utf8')
const KRAKOW = 3094802
const DAY = 86_400_000

const realFetch = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  switch (url.hostname) {
    case 'api.open-meteo.com':
      return forecast(url)
    case 'geocoding-api.open-meteo.com':
      return geocoding(url)
    case 'archive-api.open-meteo.com':
      return archive(url)
    case 'power.larc.nasa.gov':
      return power(url)
    case '127.0.0.1':
    case 'localhost':
      return realFetch(input, init)
    default:
      throw new TypeError(`e2e: no network for ${url.hostname}`)
  }
}

const json = (body, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

/** Today in Kraków (UTC+1 in winter, +2 in summer), as YYYY-MM-DD. */
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

const addDays = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)

/** The recorded response with every date moved so that `first` becomes today. */
function movedToToday(text, first) {
  const shift = Math.round((Date.parse(today()) - Date.parse(first)) / DAY)
  return text.replace(/\d{4}-\d{2}-\d{2}/g, (date) => addDays(date, shift))
}

function forecast(url) {
  const p = url.searchParams
  if (p.has('current')) {
    const text = fixture('current-krakow')
    return json(movedToToday(text, JSON.parse(text).current.time.slice(0, 10)))
  }
  if (p.has('hourly')) {
    const text = fixture('forecast-krakow')
    return json(movedToToday(text, JSON.parse(text).daily.time[0]))
  }
  // The recent days for the climate page: past_days before today, forecast_days from it.
  const start = addDays(today(), -Number(p.get('past_days')))
  const days = Number(p.get('past_days')) + Number(p.get('forecast_days'))
  return json(openMeteoDaily(p, dates(start, addDays(start, days - 1)), 2))
}

function geocoding(url) {
  if (url.pathname.endsWith('/search')) {
    const name = (url.searchParams.get('name') ?? '').toLowerCase()
    return json(fixture(name.startsWith('kra') ? 'search-krakow-pl' : 'search-empty'))
  }
  // /v1/get: Open-Meteo answers 400 for an id it does not know.
  return Number(url.searchParams.get('id')) === KRAKOW
    ? json(fixture('get-place-krakow-pl'))
    : json({ error: true, reason: 'Location not found' }, 400)
}

function archive(url) {
  const p = url.searchParams
  return json(openMeteoDaily(p, dates(p.get('start_date'), p.get('end_date')), 0))
}

function power(url) {
  const p = url.searchParams
  const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`
  const all = dates(iso(p.get('start')), iso(p.get('end')))
  const column = (pick) =>
    Object.fromEntries(all.map((date) => [date.replaceAll('-', ''), pick(weather(date, 0))]))
  return json({
    properties: {
      parameter: {
        T2M_MAX: column((w) => w.max),
        T2M_MIN: column((w) => w.min),
        T2M: column((w) => w.mean),
        PRECTOTCORR: column((w) => w.rain),
        PRECSNOLAND: column((w) => (w.mean < 0 ? w.rain : 0))
      }
    }
  })
}

function dates(start, end) {
  const out = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** A day's weather: a seasonal curve, a little year-to-year spread, `warmer` degrees added. */
function weather(date, warmer) {
  const t = Date.parse(date)
  const dayOfYear = (t - Date.UTC(new Date(t).getUTCFullYear(), 0, 1)) / DAY
  const spread = ((Math.floor(t / DAY) * 7) % 5) - 2
  const mean =
    Math.round(
      (8.5 - 10.5 * Math.cos((2 * Math.PI * (dayOfYear - 20)) / 365) + spread * 0.8 + warmer) * 10
    ) / 10
  return {
    mean,
    max: Math.round((mean + 4.5) * 10) / 10,
    min: Math.round((mean - 4) * 10) / 10,
    rain: spread > 0 ? 2.4 : 0.2
  }
}

function openMeteoDaily(params, days, warmer) {
  const all = days.map((date) => weather(date, warmer))
  return {
    latitude: Number(params.get('latitude')),
    longitude: Number(params.get('longitude')),
    elevation: 219,
    timezone: 'Europe/Warsaw',
    utc_offset_seconds: 3600,
    daily: {
      time: days,
      temperature_2m_max: all.map((w) => w.max),
      temperature_2m_min: all.map((w) => w.min),
      temperature_2m_mean: all.map((w) => w.mean),
      precipitation_sum: all.map((w) => w.rain),
      snowfall_sum: all.map((w) => (w.mean < 0 ? Math.round(w.rain * 0.7 * 10) / 10 : 0))
    }
  }
}
