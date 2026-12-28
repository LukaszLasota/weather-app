// The production web server for the end-to-end tests: serves the static
// build (.output/public) by the rewrite rules of scripts/deploy/htaccess and
// proxies /api to the API on API_PORT. Of the headers there it sends the
// Content-Security-Policy, which tests/test.ts watches over.
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withInlineScripts } from '../../../../scripts/deploy/inline-scripts.mjs'

const ROOT = fileURLToPath(new URL('../../.output/public/', import.meta.url))
const PORT = Number(process.env.PORT ?? 3100)
const API_PORT = Number(process.env.API_PORT ?? 3101)

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8'
}

const rules = (name) =>
  readFileSync(new URL(`../../../../scripts/deploy/${name}`, import.meta.url), 'utf8')
const policyIn = (htaccess) =>
  /^\s*Header always set Content-Security-Policy "(.+)"$/m.exec(htaccess)[1]
const PAGES_POLICY = policyIn(withInlineScripts(rules('htaccess'), ROOT))
const API_POLICY = policyIn(rules('htaccess-api'))
// The rule that waits there for an emergency; a test lets it in with a cookie.
// Let in for real, it must not stop these tests, and the deploy with them.
const SW_OFF = /^(?:# )?RewriteRule \^sw\\\.js\$ \/(\S+) \[L\]$/m.exec(rules('htaccess'))[1]

// Every request through the proxy gets its own client address, so the
// per-client limits (tested on their own in the API) never slow the tests.
let client = 0

const isFile = (path) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function send(res, path, status = 200) {
  const stream = createReadStream(path)
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
  res.writeHead(status, {
    'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    'content-security-policy': PAGES_POLICY
  })
  stream.pipe(res)
}

function proxy(req, res) {
  client += 1
  const upstream = request(
    {
      host: '127.0.0.1',
      port: API_PORT,
      method: req.method,
      path: req.url,
      headers: {
        ...req.headers,
        'x-forwarded-for': `10.${(client >> 16) & 255}.${(client >> 8) & 255}.${client & 255}`
      }
    },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, {
        ...answer.headers,
        'content-security-policy': API_POLICY
      })
      answer.pipe(res)
    }
  )
  upstream.on('error', () => {
    res.writeHead(502)
    res.end()
  })
  req.pipe(upstream)
}

/** The bare root: the saved language, else Polish when the browser lists it first, else English. */
function rootLanguage(req) {
  const saved = /(?:^|;\s*)i18n_redirected=(pl|en)(?:;|$)/.exec(req.headers.cookie ?? '')
  if (saved) return saved[1]
  return /^pl(?:-|,|;|$)/i.test(req.headers['accept-language'] ?? '') ? 'pl' : 'en'
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  // Tests ask for trouble with a cookie.
  const asked = (cookie) => (req.headers.cookie ?? '').split('; ').includes(cookie)
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    if (asked(`e2e_silent=${pathname}`)) return
    if (asked(`e2e_slow=${pathname}`)) return setTimeout(() => proxy(req, res), 1_000)
    return proxy(req, res)
  }
  if (pathname === '/') {
    res.writeHead(302, { location: `/${rootLanguage(req)}/`, vary: 'Accept-Language, Cookie' })
    return res.end()
  }
  let path
  try {
    path = normalize(join(ROOT, decodeURIComponent(pathname)))
  } catch {
    path = ''
  }
  if (!path.startsWith(ROOT)) {
    res.writeHead(400)
    return res.end()
  }
  if (pathname === '/sw.js' && asked('e2e_sw=off')) return send(res, join(ROOT, SW_OFF))
  // A page that never comes, as on a train.
  if (req.headers['sec-fetch-mode'] === 'navigate' && asked('e2e_page=silent')) return
  if (isFile(path)) return send(res, path)
  if (isFile(join(path, 'index.html'))) return send(res, join(path, 'index.html'))
  // Missing build assets, message files and Storybook files stay 404; any
  // other path gets the app shell.
  if (['/_nuxt/', '/_i18n/', '/storybook/'].some((prefix) => pathname.startsWith(prefix))) {
    res.writeHead(404)
    return res.end()
  }
  return send(res, join(ROOT, '200.html'))
}).listen(PORT, '127.0.0.1')
