import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SourceError } from '../http/source-error.js'
import { FEWEST_GAUGES, ImgwClient } from './imgw.client.js'

const answer = (body: string, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })))
const failure = (fetchFn: typeof fetch) =>
  new ImgwClient(fetchFn).meteoWarnings().catch((error: unknown) => error)

afterEach(() => vi.restoreAllMocks())

describe('ImgwClient', () => {
  it('asks each list at its own address', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json([])))
    const client = new ImgwClient(fetchFn)
    expect(await client.meteoWarnings()).toEqual({ warnings: [], complete: true })
    expect(await client.hydroWarnings()).toEqual({ warnings: [], complete: true })
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
      'https://danepubliczne.imgw.pl/api/data/warningsmeteo',
      'https://danepubliczne.imgw.pl/api/data/warningshydro'
    ])
  })

  it('tells a source that is down from one that sends something else', async () => {
    const down = [
      vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed'))),
      answer('', 503),
      answer('', 429)
    ]
    for (const fetchFn of down)
      expect(await failure(fetchFn)).toMatchObject({ kind: 'unavailable' })
    const wrong = [answer('', 404), answer('<html>'), answer('{"message":"Błąd"}')]
    for (const fetchFn of wrong)
      expect(await failure(fetchFn)).toMatchObject({ kind: 'bad_response' })
    expect(await failure(down[0]!)).toBeInstanceOf(SourceError)
  })

  it('gives up after its time limit', async () => {
    const never = vi.fn<typeof fetch>(
      (_, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error))
        )
    )
    await expect(new ImgwClient(never, 10).meteoWarnings()).rejects.toMatchObject({
      kind: 'unavailable'
    })
  })

  it('logs how many entries it left out, and what was wrong with them', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const good = {
      numer: '1',
      biuro: 'Biuro w Krakowie',
      zdarzenie: 'Susza hydrologiczna',
      stopień: '-1',
      data_od: '2026-05-08 08:47:41',
      data_do: '9999-12-31 23:59:59',
      opublikowano: '2026-05-08 08:46:51',
      przebieg: 'Opis',
      obszary: [{ wojewodztwo: 'śląskie', opis: 'Warta' }]
    }
    const wrong = { ...good, stopień: '7' }
    const client = new ImgwClient(answer(JSON.stringify([good, wrong])))
    expect(await client.hydroWarnings()).toMatchObject({ warnings: [{}], complete: false })
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'Of warningshydro left out 1 entries, 0 read only in part, wrong in: stopień'
      )
    )
    warn.mockClear()
    await expect(
      new ImgwClient(answer(JSON.stringify([wrong, wrong]))).hydroWarnings()
    ).rejects.toMatchObject({ kind: 'bad_response' })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('wrong in: stopień'))
    warn.mockClear()
    // Kept, but no place can be shown it.
    const nowhere = { ...good, obszary: [...good.obszary, { wojewodztwo: 'morze', opis: 'X' }] }
    expect(await new ImgwClient(answer(JSON.stringify([nowhere]))).hydroWarnings()).toMatchObject({
      warnings: [{}],
      complete: false
    })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('wrong in: obszary'))
  })
})

describe('ImgwClient.gauges', () => {
  const gauges = (count: number, change: (i: number) => object = () => ({})) =>
    Array.from({ length: count }, (_, i) => ({
      id_stacji: String(i),
      stacja: 'Mielec 2',
      rzeka: 'Wisłoka',
      lat: '50.29',
      lon: '21.41',
      stan_ostrzegawczy: '480',
      stan_alarmowy: '650',
      stan_wody: '232',
      stan_wody_data_pomiaru: '2026-12-23 11:40:00',
      ...change(i)
    }))
  const read = (list: object[]) => new ImgwClient(answer(JSON.stringify(list))).gauges()

  beforeEach(() => void vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}))

  it('gives the gauges, also when some are silent or unreadable', async () => {
    expect(await read(gauges(FEWEST_GAUGES))).toHaveLength(FEWEST_GAUGES)
    const half = gauges(600, (i) => (i < 300 ? { stan_wody: 'b/d' } : {}))
    expect(await read(half)).toHaveLength(600)
    const silent = gauges(600, () => ({ stan_wody: null, stan_wody_data_pomiaru: null }))
    expect(await read(silent)).toHaveLength(600)
  })

  it('refuses a list that is empty, cut or in another shape', async () => {
    const lists = [
      [],
      gauges(FEWEST_GAUGES - 1),
      // Without these two a gauge counts as one that has no levels.
      gauges(600, () => ({ stan_ostrzegawczy: undefined })),
      gauges(600, (i) => (i < 301 ? { stan_wody: 'b/d' } : {})),
      // Those left would do, but the nearest one of many places would be gone.
      gauges(600, (i) => (i < 250 ? { lat: 'x' } : {}))
    ]
    for (const list of lists)
      await expect(read(list)).rejects.toMatchObject({ kind: 'bad_response' })
  })
})
