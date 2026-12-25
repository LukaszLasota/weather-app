// Tests for server/relay/app.cjs: the real file between a client and an HTTP
// server on a unix socket in place of the API.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { Agent, createServer, get, request } from 'node:http'
import { connect, createServer as createTcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'

const cleanups = []
after(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
})

async function freePort() {
  const server = createTcpServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  await once(server, 'close')
  return port
}

/** The relay as installed on the server; `api` answers behind it, null for none. */
async function relayTo(api) {
  const home = mkdtempSync(join(tmpdir(), 'weatherhub-relay-'))
  cleanups.push(() => rmSync(home, { recursive: true, force: true }))
  for (const dir of ['relay', 'run']) mkdirSync(join(home, dir))
  copyFileSync(
    join(import.meta.dirname, 'server', 'relay', 'app.cjs'),
    join(home, 'relay', 'app.cjs')
  )
  const socket = join(home, 'run', 'api.sock')
  const start = async (handler) => {
    const server = createServer(handler).listen(socket)
    await once(server, 'listening')
    cleanups.push(() => server.close().closeAllConnections())
    return server
  }
  const server = api && (await start(api))
  const port = await freePort()
  const child = spawn(process.execPath, [join(home, 'relay', 'app.cjs')], {
    env: { PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  cleanups.push(() => child.kill('SIGKILL'))
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part))
  for (let i = 0; ; i++) {
    const probe = connect(port, '127.0.0.1')
    const up = await new Promise((resolve) =>
      probe.on('connect', () => resolve(true)).on('error', () => resolve(false))
    )
    probe.destroy()
    if (up) break
    assert.ok(i < 100, 'the relay did not start')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  /** One request; the answer with its body as text. */
  const ask = async (method, path, { headers = {}, body, agent = false } = {}) => {
    const sent = request({ port, method, path, headers, agent })
    sent.end(body)
    const [answer] = await once(sent, 'response')
    return { status: answer.statusCode, raw: answer.rawHeaders, body: await text(answer) }
  }
  return { ask, child, output: () => output, port, server, start }
}

/** Answers with what arrived. */
async function echo(req, res) {
  const { method, url, headers } = req
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ method, url, headers, body: await text(req) }))
}

const valuesOf = (raw, name) => raw.filter((_, i) => i % 2 && raw[i - 1].toLowerCase() === name)

test('a visitor cannot take the address from LiteSpeed off a request', async () => {
  const { ask } = await relayTo(echo)
  const { body } = await ask('GET', '/api/x', {
    headers: { connection: 'close, X-Forwarded-For', 'x-forwarded-for': '203.0.113.5' }
  })
  assert.equal(JSON.parse(body).headers['x-forwarded-for'], '203.0.113.5')
})

test('passes the method, the address, the headers and the body unchanged', async () => {
  const { ask } = await relayTo(echo)
  const url = '/api/auth/callback/google?code=4%2f0A&scope=a+b%20c'
  const { status, body } = await ask('PUT', url, {
    headers: {
      host: 'weatherhub.example',
      origin: 'https://weatherhub.example',
      cookie: 'a=1; b=2',
      'content-type': 'application/json',
      'x-forwarded-for': '1.2.3.4, 203.0.113.5',
      'x-forwarded-proto': 'https'
    },
    body: '{"name":"Łódź"}'
  })
  assert.equal(status, 200)
  const { connection, ...arrived } = JSON.parse(body).headers
  assert.equal(connection, 'keep-alive')
  assert.deepEqual(
    { ...JSON.parse(body), headers: arrived },
    {
      method: 'PUT',
      url,
      headers: {
        host: 'weatherhub.example',
        origin: 'https://weatherhub.example',
        cookie: 'a=1; b=2',
        'content-type': 'application/json',
        'content-length': '18',
        'x-forwarded-for': '1.2.3.4, 203.0.113.5',
        'x-forwarded-proto': 'https'
      },
      body: '{"name":"Łódź"}'
    }
  )
})

test('every request says where its body ends', async () => {
  const { ask } = await relayTo(echo)
  const framing = async (method, options) => {
    const { headers, body } = JSON.parse((await ask(method, '/api/x', options)).body)
    return [headers['content-length'], headers['transfer-encoding'], body]
  }
  assert.deepEqual(await framing('GET'), [undefined, undefined, ''])
  assert.deepEqual(await framing('POST', { headers: { 'content-length': '0' } }), [
    '0',
    undefined,
    ''
  ])
  assert.deepEqual(await framing('DELETE'), ['0', undefined, ''])
  // Without a length the body must not run into the next request.
  const chunked = { headers: { 'transfer-encoding': 'chunked' }, body: 'GET /api/y HTTP/1.1' }
  assert.deepEqual(await framing('DELETE', chunked), [undefined, 'chunked', 'GET /api/y HTTP/1.1'])
})

test('passes the status and each Set-Cookie line, but not the headers of one connection', async () => {
  const { ask } = await relayTo((req, res) => {
    res.writeHead(req.url === '/api/none' ? 204 : 409, {
      'Set-Cookie': ['__Host-a=1; Path=/; Secure', '__Host-b=2; Path=/; Secure'],
      'Retry-After': '30',
      Connection: 'keep-alive',
      'Keep-Alive': 'timeout=5'
    })
    res.end()
  })
  for (const [path, status] of [
    ['/api/none', 204],
    ['/api/some', 409]
  ]) {
    const answer = await ask('POST', path)
    assert.equal(answer.status, status)
    assert.deepEqual(valuesOf(answer.raw, 'set-cookie'), [
      '__Host-a=1; Path=/; Secure',
      '__Host-b=2; Path=/; Secure'
    ])
    assert.deepEqual(valuesOf(answer.raw, 'retry-after'), ['30'])
    assert.deepEqual(valuesOf(answer.raw, 'keep-alive'), [])
    assert.equal(valuesOf(answer.raw, 'date').length, 1)
  }
})

test('answers 503 while the API is down, and works again once it is back', async () => {
  const { ask, start, child } = await relayTo(null)
  const down = await ask('POST', '/api/auth/sign-out')
  assert.equal(down.status, 503)
  assert.deepEqual(JSON.parse(down.body), {
    statusCode: 503,
    error: 'api_down',
    message: 'The API does not answer now'
  })
  assert.deepEqual(valuesOf(down.raw, 'cache-control'), ['no-store'])
  await start(echo)
  assert.equal((await ask('GET', '/api/health')).status, 200)
  assert.equal(child.exitCode, null)
})

test('sends an answer on as it comes, before it is complete', async () => {
  let finish
  const { port } = await relayTo((_req, res) => {
    res.write('first')
    finish = () => res.end('last')
  })
  const [answer] = await once(get({ port, path: '/api/stream', agent: false }), 'response')
  const [part] = await once(answer, 'data')
  assert.equal(String(part), 'first')
  finish()
  assert.equal(await text(answer), 'last')
})

test('an answer cut short does not look complete, and the relay goes on', async () => {
  const { ask, child, output } = await relayTo((req, res) => {
    if (req.url !== '/api/cut') return echo(req, res)
    res.write('half')
    setTimeout(() => res.destroy(), 50)
  })
  await assert.rejects(ask('GET', '/api/cut'), /aborted|ECONNRESET/)
  assert.equal((await ask('GET', '/api/health')).status, 200)
  assert.equal(child.exitCode, null)
  assert.equal(output(), '')
})

test('a visitor who leaves ends the request to the API, and the relay goes on', async () => {
  const left = []
  const { ask, port, child, output } = await relayTo((req, res) => {
    if (req.url === '/api/health') return echo(req, res)
    left.push(once(res, 'close'))
    req.on('error', () => {})
  })
  // One waits for an answer, one is still sending its body.
  const waiting = get({ port, path: '/api/slow', agent: false })
  const sending = request({ port, method: 'POST', path: '/api/slow', agent: false })
  sending.write('half')
  for (const visitor of [waiting, sending]) visitor.on('error', () => {})
  while (left.length < 2) await new Promise((resolve) => setTimeout(resolve, 20))
  for (const visitor of [waiting, sending]) visitor.destroy()
  await Promise.all(left)
  assert.equal((await ask('GET', '/api/health')).status, 200)
  assert.equal(child.exitCode, null)
  assert.equal(output(), '')
})

test('the API may answer before it has read the whole body', async () => {
  const { ask, child, server } = await relayTo((_req, res) => {
    res.writeHead(413)
    res.end('too large')
  })
  const body = 'x'.repeat(1_000_000)
  const answers = await Promise.all(
    Array.from({ length: 20 }, () => ask('POST', '/api/account/data', { body }))
  )
  assert.deepEqual(new Set(answers.map((answer) => answer.status)), new Set([413]))
  assert.deepEqual(new Set(answers.map((answer) => answer.body)), new Set(['too large']))
  assert.equal(child.exitCode, null)
  // No connection to the API outlives its answer.
  const open = () => new Promise((resolve) => server.getConnections((_e, n) => resolve(n)))
  for (let i = 0; (await open()) > 0; i++) {
    assert.ok(i < 100, 'connections stay open')
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
})

for (const [name, api, status] of [
  ['an API that refuses a large body', (_req, res) => res.writeHead(404).end('no'), 404],
  ['an API that is down', null, 503]
]) {
  test(`${name} does not hold up the next request on the connection`, async () => {
    const { ask } = await relayTo(api)
    const agent = new Agent({ keepAlive: true, maxSockets: 1 })
    cleanups.push(() => agent.destroy())
    const late = AbortSignal.timeout(5000)
    const both = (async () => {
      const body = 'x'.repeat(1_000_000)
      const first = await ask('POST', '/api/x', { body, agent })
      const second = await ask('GET', '/api/x', { agent })
      return [first.status, second.status]
    })()
    const timeout = once(late, 'abort').then(() => 'the second request got no answer')
    assert.deepEqual(await Promise.race([both, timeout]), [status, status])
  })
}

test('started by hand it refuses to open a port', () => {
  const file = join(import.meta.dirname, 'server', 'relay', 'app.cjs')
  const result = spawnSync(process.execPath, [file], { env: {}, encoding: 'utf8', timeout: 5000 })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /The web server starts the relay/)
})
