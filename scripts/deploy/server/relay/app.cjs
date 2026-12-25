'use strict'
// The way from the web server to the API. LiteSpeed cannot proxy to a unix
// socket from .htaccess, but it starts this file as our user (htaccess-api)
// and hands it every request under /api; the file passes them on to the
// socket in run/, which no other account can open. A port on the loopback
// interface is shared by every account on the server: while the API is down,
// another one could take it and read the cookies and passwords sent to it.
//
// install-server.sh installs it as ~/weatherhub/relay/app.cjs, next to run/.
// It keeps nothing and logs nothing. CommonJS: LiteSpeed loads it by require().
const http = require('node:http')
const { join } = require('node:path')
const { pipeline } = require('node:stream')

const SOCKET = join(__dirname, '..', 'run', 'api.sock')

/** They describe one connection, not the message: each side has its own. */
const PER_CONNECTION = new Set([
  'connection',
  'expect',
  'keep-alive',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
])

const DOWN = JSON.stringify({
  statusCode: 503,
  error: 'api_down',
  message: 'The API does not answer now'
})

// Headers that the visitor names in Connection are passed on, not dropped: it
// could name X-Forwarded-For and lose the address the rate limits count by.
function requestHeaders(req) {
  const headers = {}
  for (const [name, value] of Object.entries(req.headers))
    if (!PER_CONNECTION.has(name)) headers[name] = value
  // A body must say where it ends: Node adds nothing to a DELETE, and the API
  // would take its body for the next request.
  if (req.headers['transfer-encoding'] !== undefined) headers['transfer-encoding'] = 'chunked'
  else if (headers['content-length'] === undefined && !['GET', 'HEAD'].includes(req.method))
    headers['content-length'] = '0'
  // An API that refuses a body answers before the end of it. Told to close,
  // it would do so at once, and the answer could be lost with the connection.
  headers.connection = 'keep-alive'
  return headers
}

/** Name, value, name, value: several Set-Cookie lines stay several lines. */
const responseHeaders = ({ rawHeaders }) =>
  rawHeaders.filter((_, i) => !PER_CONNECTION.has(rawHeaders[i - (i % 2)].toLowerCase()))

const server = http.createServer((req, res) => {
  const { method, url } = req
  // A new connection each time, which `agent: false` closes after the answer:
  // on a socket it costs next to nothing, and a kept one may be closed by the
  // API in the moment it is used again.
  const up = http.request(
    { socketPath: SOCKET, agent: false, method, path: url, headers: requestHeaders(req) },
    (answer) => {
      res.writeHead(answer.statusCode, responseHeaders(answer))
      // An answer cut short ends the connection, so it never looks complete.
      pipeline(answer, res, () => {})
    }
  )
  up.on('error', () => {
    if (res.headersSent) return
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(DOWN)
  })
  // The answer is out, or the visitor left: the API need not go on. What is
  // left of the body is read and dropped, or the next request on this
  // connection would wait behind it.
  res.on('close', () => {
    up.destroy()
    req.unpipe(up)
    req.resume()
  })
  req.pipe(up)
})

// LiteSpeed is the only client and closes idle connections itself. Closing
// one here could cross with a request already on its way.
server.keepAliveTimeout = 0
// LiteSpeed loads this file and puts its own socket in place of the address;
// PORT is for tests. Started by hand, it would open the API on a port to
// everyone on the server.
if (require.main === module && !process.env.PORT)
  throw new Error('The web server starts the relay; see docs/deployment.md')
server.listen(process.env.PORT || 0, '127.0.0.1')
