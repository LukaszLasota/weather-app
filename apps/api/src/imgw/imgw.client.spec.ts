import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SourceError } from '../http/source-error.js'
import { ImgwClient } from './imgw.client.js'

const answer = (body: string, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })))
const failure = (fetchFn: typeof fetch) =>
  new ImgwClient(fetchFn).meteoWarnings().catch((error: unknown) => error)

afterEach(() => vi.restoreAllMocks())

describe('ImgwClient', () => {
  it('asks each list at its own address', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json([])))
    const client = new ImgwClient(fetchFn)
    expect(await client.meteoWarnings()).toEqual([])
    expect(await client.hydroWarnings()).toEqual([])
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
    expect(await client.hydroWarnings()).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Left out 1 entries of warningshydro, wrong in: stopień')
    )
    warn.mockClear()
    await expect(
      new ImgwClient(answer(JSON.stringify([wrong, wrong]))).hydroWarnings()
    ).rejects.toMatchObject({ kind: 'bad_response' })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('wrong in: stopień'))
  })
})
