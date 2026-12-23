import { Logger } from '@nestjs/common'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEWEST_STATIONS, GiosClient } from './gios.client.js'

// Recorded on 2026-12-23: a station with an index, one with every field null
// and one with "Brak indeksu" (-1).
const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), 'utf8'))
type Raw = Record<string, unknown>
const list = () => recorded('stations') as { 'Lista stacji pomiarowych': Raw[] }
/** The recorded stations with as many copies of the last as a list must have. */
const fullList = () => {
  const body = list()
  const stations = body['Lista stacji pomiarowych']
  for (let id = 90_000; stations.length < FEWEST_STATIONS; id++)
    stations.push({ ...stations[2], 'Identyfikator stacji': id })
  return body
}
const indexes = recorded('indexes') as Record<string, { AqIndex: Raw }>

const clientFor = (body: unknown) => {
  const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body)))
  return { client: new GiosClient(fetchFn), fetchFn }
}

afterEach(() => vi.restoreAllMocks())

describe('GiosClient.stations', () => {
  it('reads the stations, with the voivodeship as its code', async () => {
    const { client, fetchFn } = clientFor(fullList())
    const stations = await client.stations()
    expect(stations).toHaveLength(FEWEST_STATIONS)
    expect(stations[0]).toEqual({
      id: 400,
      name: 'Kraków, Aleja Krasińskiego',
      latitude: 50.057678,
      longitude: 19.926189,
      voivodeship: '12'
    })
    expect(stations.every(({ voivodeship }) => voivodeship)).toBe(true)
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe('https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll?page=0&size=500')
    // Asked for plain JSON alone, GIOŚ answers 406.
    expect(new Headers(init!.headers).get('accept')).toContain('application/ld+json')
  })

  it('leaves out only the station it cannot read, and says so', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const body = fullList()
    const raw = body['Lista stacji pomiarowych']
    raw.push({ ...raw[0], 'WGS84 φ N': 'x' })
    raw[1]!['Województwo'] = 'NIEZNANE'
    const stations = await clientFor(body).client.stations()
    expect(stations).toHaveLength(FEWEST_STATIONS)
    expect(stations.slice(0, 2).map(({ voivodeship }) => voivodeship)).toEqual(['12', null])
    expect(warn).toHaveBeenCalledWith('Left out 1 stations, wrong in: WGS84 φ N')
  })

  it('takes a cut list, no stations or another answer for a bad response', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const cut = fullList()
    cut['Lista stacji pomiarowych'].pop()
    const half = fullList()
    const raw = half['Lista stacji pomiarowych']
    raw.push(...raw.map((station) => ({ ...station, 'WGS84 φ N': 'x' })))
    for (const body of [cut, half, { 'Lista stacji pomiarowych': [] }, [], { message: 'x' }])
      await expect(clientFor(body).client.stations()).rejects.toMatchObject({
        source: 'GIOŚ',
        kind: 'bad_response'
      })
    expect(warn).toHaveBeenCalledWith(`Refused the stations: ${FEWEST_STATIONS - 1}, 0 not read`)
  })
})

describe('GiosClient.index', () => {
  const ids = Object.keys(indexes).map(Number)
  const indexOf = (id: number, change: Raw = {}) =>
    clientFor({ AqIndex: { ...indexes[id]!.AqIndex, ...change } }).client.index(id)

  it('gives the index with its hour in UTC', async () => {
    expect(await indexOf(400)).toEqual({ index: 1, measuredAt: '2026-12-23T14:00:00.000Z' })
  })

  it('reads the hour as Polish time in summer too', async () => {
    // GIOŚ: only its archive is in UTC+1 all year, the current data are in local time.
    const time = 'Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st'
    expect((await indexOf(400, { [time]: '2026-07-01 15:00:00' }))!.measuredAt).toBe(
      '2026-07-01T13:00:00.000Z'
    )
  })

  it('gives null for both ways of saying there is no index', async () => {
    const without = ids.filter((id) => id !== 400)
    expect(without).toHaveLength(2)
    for (const id of without) expect(await indexOf(id)).toBeNull()
  })

  it('gives null for an index without a time', async () => {
    const time = 'Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st'
    expect(await indexOf(400, { [time]: null })).toBeNull()
    expect(await indexOf(400, { [time]: 'x' })).toBeNull()
  })

  it('refuses the index of another station and another answer', async () => {
    const wrong = { kind: 'bad_response' }
    await expect(indexOf(400, { 'Identyfikator stacji pomiarowej': 401 })).rejects.toMatchObject(
      wrong
    )
    await expect(clientFor({ error: 'x' }).client.index(400)).rejects.toMatchObject(wrong)
  })
})
