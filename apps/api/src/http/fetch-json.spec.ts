import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { MAX_BODY_BYTES, fetchJson } from './fetch-json.js'

let server: Server | undefined

/** What fetchJson gives for a real answer of a local server. */
async function answerOf(listener: RequestListener, timeoutMs = 2000): Promise<unknown> {
  server = createServer(listener)
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return fetchJson('Test', `http://127.0.0.1:${port}/`, timeoutMs).catch((error: unknown) => error)
}

afterEach(() => {
  server?.closeAllConnections()
  server?.close()
})

describe('fetchJson', () => {
  it('reads JSON in UTF-8, also with a byte order mark', async () => {
    expect(await answerOf((_, res) => res.end('\ufeff{"a":"Żółć"}'))).toEqual({ a: 'Żółć' })
  })

  it('is a bad response when the body is not JSON or is empty', async () => {
    for (const body of ['<html>', '']) {
      expect(await answerOf((_, res) => res.end(body))).toMatchObject({
        source: 'Test',
        kind: 'bad_response'
      })
      server!.close()
    }
  })

  it('stops reading a body that is too large', async () => {
    let sent = 0
    const chunk = Buffer.alloc(500_000, ' ')
    const error = await answerOf((_, res) => {
      const send = () => {
        if (res.destroyed) return
        sent += chunk.byteLength
        res.write(chunk, () => setImmediate(send))
      }
      send()
    })
    expect(error).toMatchObject({ kind: 'bad_response' })
    expect(sent).toBeLessThan(MAX_BODY_BYTES * 3)
  })

  it('is unavailable when the body does not come in time', async () => {
    const error = await answerOf((_, res) => void res.write('{"a":'), 100)
    expect(error).toMatchObject({ kind: 'unavailable' })
  })
})
