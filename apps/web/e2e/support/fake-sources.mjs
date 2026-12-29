// Loaded into the API with `node --import` for the end-to-end tests: the real
// API, database and HTTP stack, with `fetch` answering for Open-Meteo, NASA
// POWER, IMGW, GIOŚ, Have I Been Pwned, the sign-ins of Google and GitHub and the push service of Chrome instead of the network. Forecasts are the recorded Kraków
// responses moved to today; climate series are made up but plausible (a
// seasonal curve, the recent days a little warmer than the normal).
import { createHash } from 'node:crypto'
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
    case 'air-quality-api.open-meteo.com':
      return json(airQuality())
    case 'api.gios.gov.pl':
      return gios(url)
    case 'danepubliczne.imgw.pl':
      return imgw(url)
    case 'power.larc.nasa.gov':
      return power(url)
    case 'oauth2.googleapis.com':
      return googleTokens(init)
    case 'github.com':
      return json({ access_token: codeOf(init), token_type: 'bearer', scope: 'user:email' })
    case 'api.github.com':
      return github(url, init)
    case 'api.pwnedpasswords.com':
      return leakedPasswords(url)
    case 'lh3.googleusercontent.com':
      return new Response(PHOTO)
    case 'fcm.googleapis.com':
      return push(url, init)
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

// The one password that has leaked here; see e2e/tests/password.e2e.ts.
const LEAKED = createHash('sha1').update('mleko z miodem').digest('hex').toUpperCase()
const leakedPasswords = ({ pathname }) =>
  new Response(
    ['0'.repeat(35) + ':1', pathname.endsWith(LEAKED.slice(0, 5)) && `${LEAKED.slice(5)}:7`]
      .filter(Boolean)
      .join('\r\n')
  )

// Takes only what the real one would; an address that ends with "gone" is none any more.
function push({ pathname }, { method, headers: sent, body }) {
  const headers = new Headers(sent)
  const right =
    method === 'POST' &&
    /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/.test(headers.get('authorization')) &&
    headers.get('content-encoding') === 'aes128gcm' &&
    Number(headers.get('ttl')) > 0 &&
    body.length > 0
  return new Response(null, { status: pathname.endsWith('gone') ? 410 : right ? 201 : 400 })
}

// Who signs in is written in the one-time code: { sub, name, email, picture? }
// as base64url JSON (see personCode in e2e/tests/account.e2e.ts).
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgSHnyHwADvAIwo8Ur7QAAAABJRU5ErkJggg==',
  'base64'
)
const codeOf = (init) => new URLSearchParams(String(init.body)).get('code')
const personOf = (code) => JSON.parse(Buffer.from(code, 'base64url').toString())

function googleTokens(init) {
  const claims = { ...personOf(codeOf(init)), email_verified: true }
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  // Better Auth has it from Google itself, so it reads the token unsigned.
  const idToken = `${part({ alg: 'none' })}.${part(claims)}.x`
  return json({ access_token: 'e2e', token_type: 'Bearer', expires_in: 3600, id_token: idToken })
}

function github(url, init) {
  const token = new Headers(init.headers).get('authorization').replace(/^\w+ /, '')
  const { sub, name, email } = personOf(token)
  if (url.pathname === '/user/emails') return json([{ email, verified: true, primary: true }])
  return json({ id: Number(sub), login: 'e2e', name, email: null })
}

/** Today in Kraków, as YYYY-MM-DD. */
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

/** Kraków's offset from UTC now, in seconds: 3600 in winter, 7200 in summer. */
function offsetSeconds(at = new Date()) {
  const zone = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw',
    timeZoneName: 'shortOffset'
  })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName').value
  // "GMT+1", or "GMT+01:00" in some ICU versions.
  const [, sign = '+', hours = '0', minutes = '0'] =
    /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/.exec(zone) ?? []
  return (sign === '-' ? -1 : 1) * (Number(hours) * 3600 + Number(minutes) * 60)
}

/** The current hour in Kraków, as YYYY-MM-DDTHH:00, as Open-Meteo starts a forecast. */
function thisHour() {
  return `${new Date(Date.now() + offsetSeconds() * 1000).toISOString().slice(0, 13)}:00`
}

const addDays = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)

/**
 * A recorded response as if fetched now: every date moved by whole days so
 * that `firstDay` becomes today, Kraków's offset now, then `setHours` for
 * the times that follow the clock.
 */
function recorded(name, firstDay, setHours) {
  const text = fixture(name)
  const shift = Math.round((Date.parse(today()) - Date.parse(firstDay(JSON.parse(text)))) / DAY)
  const data = JSON.parse(text.replace(/\d{4}-\d{2}-\d{2}/g, (date) => addDays(date, shift)))
  data.utc_offset_seconds = offsetSeconds()
  setHours(data)
  return data
}

function forecast(url) {
  const p = url.searchParams
  if (p.has('current'))
    return json(
      recorded(
        'current-krakow',
        (d) => d.current.time.slice(0, 10),
        (d) => {
          d.current.time = thisHour()
        }
      )
    )
  if (p.has('hourly'))
    return json(
      recorded(
        'forecast-krakow',
        (d) => d.daily.time[0],
        (d) => {
          const first = Date.parse(`${thisHour()}Z`)
          d.hourly.time = d.hourly.time.map((_, i) =>
            new Date(first + i * 3_600_000).toISOString().slice(0, 16)
          )
        }
      )
    )
  // The recent days for the climate page: past_days before today, forecast_days from it.
  const start = addDays(today(), -Number(p.get('past_days')))
  const days = Number(p.get('past_days')) + Number(p.get('forecast_days'))
  return json(openMeteoDaily(p, dates(start, addDays(start, days - 1)), 2))
}

/**
 * The places /v1/get knows: Kraków, Warsaw, whose climate archive is not whole
 * (prepare-db.mjs), and one place per test project for the test of a first
 * normal, so that its ERA5 cell is never prepared by other tests'
 * requests while the run lasts (a cell takes about three minutes).
 */
const PLACES = new Map([
  [KRAKOW, {}],
  [
    756135,
    {
      name: 'Warszawa',
      latitude: 52.22977,
      longitude: 21.01178,
      admin1: 'Województwo mazowieckie',
      admin2: 'Warszawa',
      admin3: 'Warszawa'
    }
  ],
  [
    3099434,
    {
      name: 'Gdańsk',
      latitude: 54.35205,
      longitude: 18.64637,
      admin1: 'Województwo pomorskie',
      admin2: 'Gdańsk',
      admin3: 'Gdańsk'
    }
  ],
  [
    3080866,
    {
      name: 'Zakopane',
      latitude: 49.29899,
      longitude: 19.94885,
      admin2: 'Powiat tatrzański',
      admin3: 'Zakopane'
    }
  ]
])

function geocoding(url) {
  if (url.pathname.endsWith('/search')) {
    const name = (url.searchParams.get('name') ?? '').toLowerCase()
    return json(fixture(name.startsWith('kra') ? 'search-krakow-pl' : 'search-empty'))
  }
  // /v1/get: Open-Meteo answers 400 with this reason for an id it does not know.
  const id = Number(url.searchParams.get('id'))
  return PLACES.has(id)
    ? json({ ...JSON.parse(fixture('get-place-krakow-pl')), id, ...PLACES.get(id) })
    : json({ error: true, reason: 'Location ID not found.' }, 400)
}

/** IMGW's Polish local time: "2026-12-23 14:00:00", `hours` from now. */
function polishTime(hours) {
  const at = Date.now() + hours * 3_600_000
  const local = at + offsetSeconds(new Date(at)) * 1000
  return new Date(local).toISOString().slice(0, 19).replace('T', ' ')
}

/** The Vistula in Kraków; the time is in UTC, unlike in the warnings. */
const gauge = (change = {}) => ({
  id_stacji: '150190340',
  stacja: 'Kraków - Bielany',
  rzeka: 'Wisła',
  lat: '50.0436',
  lon: '19.8406',
  stan_ostrzegawczy: '370',
  stan_alarmowy: '520',
  stan_wody: '196',
  stan_wody_data_pomiaru: new Date().toISOString().slice(0, 19).replace('T', ' '),
  ...change
})
/** With as many others, in the north, as make a list the API believes. */
const gauges = () => [
  gauge(),
  ...Array.from({ length: 320 }, (_, i) =>
    gauge({ id_stacji: String(i), stacja: `Łeba ${i}`, rzeka: 'Łeba', lat: '54.55', lon: '17.6' })
  )
]

/** A wind warning for Kraków and one for the Tatra county, a drought on the Soła, the gauges. */
function imgw(url) {
  if (url.pathname.endsWith('/hydro')) return json(gauges())
  if (url.pathname.endsWith('/warningshydro'))
    return json([
      {
        numer: '7',
        biuro: 'Biuro Prognoz Hydrologicznych w Krakowie',
        zdarzenie: 'Susza hydrologiczna',
        stopień: '-1',
        prawdopodobienstwo: '',
        data_od: polishTime(-240),
        data_do: '9999-12-31 23:59:59',
        opublikowano: polishTime(-240),
        przebieg: 'Spodziewane jest dalsze utrzymywanie się niskich przepływów wody.',
        komentarz: 'Brak.',
        obszary: [
          { wojewodztwo: 'małopolskie', opis: 'małopolskie, zlewnia Soły, susza hydrologiczna' }
        ]
      }
    ])
  const warning = {
    id: 'Kr1',
    nazwa_zdarzenia: 'Silny wiatr',
    stopien: '2',
    prawdopodobienstwo: '80',
    obowiazuje_od: polishTime(-1),
    obowiazuje_do: polishTime(20),
    opublikowano: polishTime(-3),
    tresc: 'Prognozuje się wystąpienie silnego wiatru, w porywach do 95 km/h.',
    komentarz: 'Brak.',
    teryt: ['1261']
  }
  return json([
    warning,
    {
      ...warning,
      id: 'Kr2',
      nazwa_zdarzenia: 'Zawieje/zamiecie śnieżne',
      stopien: '1',
      obowiazuje_od: polishTime(2),
      teryt: ['1217']
    }
  ])
}

/** 48 hours of fair air, from this hour, in UTC as asked. */
function airQuality() {
  const first = Math.floor(Date.now() / 3_600_000) * 3_600_000
  const hours = Array.from({ length: 48 }, (_, i) => first + i * 3_600_000)
  const all = (value) => hours.map(() => value)
  return {
    utc_offset_seconds: 0,
    hourly: {
      time: hours.map((at) => new Date(at).toISOString().slice(0, 16)),
      european_aqi: all(35),
      pm10: all(16.7),
      pm2_5: all(12.5),
      nitrogen_dioxide: all(7.8),
      ozone: all(33)
    }
  }
}

/** A station in Kraków, and 160 at Suwałki (the API takes fewer than 150 for a cut list). */
function gios(url) {
  const station = (id, name, latitude, longitude, voivodeship) => ({
    'Identyfikator stacji': id,
    'Nazwa stacji': name,
    'WGS84 φ N': latitude,
    'WGS84 λ E': longitude,
    Województwo: voivodeship
  })
  if (url.pathname.endsWith('/station/findAll'))
    return json({
      'Lista stacji pomiarowych': [
        station(400, 'Kraków, Aleja Krasińskiego', '50.057678', '19.926189', 'MAŁOPOLSKIE'),
        ...Array.from({ length: 160 }, (_, i) =>
          station(1000 + i, `Suwałki ${i + 1}`, '54.1', '22.9', 'PODLASKIE')
        )
      ],
      totalPages: 1
    })
  // From an hour ago: good in Kraków, very good at Suwałki, where every third has none.
  const id = Number(url.pathname.split('/').at(-1))
  return json({
    AqIndex: {
      'Identyfikator stacji pomiarowej': id,
      'Wartość indeksu': id === 400 ? 1 : id % 3 === 0 ? -1 : 0,
      'Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st': polishTime(-1)
    }
  })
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
    utc_offset_seconds: offsetSeconds(),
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
