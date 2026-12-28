// Tests for smoke.sh against a fake curl that serves canned responses.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dirname
const dirs = []
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

const page = '<title>WeatherHub</title><script type="module" src="/_nuxt/App.js"></script>'
const rootPage =
  '<html lang="en"><title>WeatherHub</title><script>location.replace("/en/")</script>' +
  '<noscript><a href="/pl/">Polski</a></noscript></html>'
const docs =
  '{"openapi":"3.0.0","paths":{"/api/forecast":{},"/api/places/search":{},"/api/places/{id}":{}}}'
const secure = 'strict-transport-security: max-age=31536000\r\nx-content-type-options: nosniff\r\n'
const policy = (scripts, frames = 'none') =>
  `content-security-policy: default-src 'none'; script-src ${scripts}; frame-ancestors '${frames}'\r\n`
const pagePolicy = policy("'self' 'sha256-abc='")
const storybookPolicy = policy("'self' 'unsafe-inline'", 'self')
const deny = `x-frame-options: DENY\r\n${pagePolicy}`
const sameOrigin = `x-frame-options: SAMEORIGIN\r\n${storybookPolicy}`
const storybook = '<title>@storybook/core</title><script src="./sb-manager/runtime.js"></script>'

const polish = 'Accept-Language: pl-PL,pl;q=0.9'
const rootTo = (lang) =>
  `HTTP/2 302\r\n${secure}location: https://x.test/${lang}/\r\nvary: Accept-Language, Cookie\r\n\r\n`

const manifest = (lang, { type = 'application/manifest+json', cache = 'no-cache' } = {}) =>
  `HTTP/2 200\r\ncontent-type: ${type}\r\ncache-control: ${cache}\r\n\r\n{ "start_url": "/${lang}/" }`

/** Responses of a healthy site, by path; `changes` replaces some of them. */
function site(changes = {}) {
  return {
    '/': rootTo('en'),
    [`/#${polish}`]: rootTo('pl'),
    [`/#${polish}#Cookie: i18n_redirected=en`]: rootTo('en'),
    '/pl/': `HTTP/2 200\r\n${secure}${deny}cache-control: no-cache\r\n\r\n${page}`,
    '/manifest.pl.webmanifest': manifest('pl'),
    '/manifest.en.webmanifest': manifest('en'),
    '/sw.js': `HTTP/2 200\r\ncontent-type: application/javascript\r\ncache-control: no-cache\r\n\r\nself`,
    '/storybook/': `HTTP/2 200\r\n${secure}${sameOrigin}cache-control: no-cache\r\n\r\n${storybook}`,
    '/storybook/iframe.html': `HTTP/2 200\r\n${secure}${sameOrigin}\r\n<div id="storybook-root">`,
    '/storybook/index.json': `HTTP/2 200\r\n${secure}${sameOrigin}cache-control: no-cache\r\n\r\n{"v":5}`,
    '/storybook/smoke-missing.js': `HTTP/2 404\r\n${secure}${sameOrigin}\r\nNot Found`,
    '/_nuxt/App.js': `HTTP/2 200\r\ncache-control: public, max-age=31536000, immutable\r\n\r\n`,
    '/_nuxt/smoke-missing.js': `HTTP/2 404\r\n${secure}\r\nNot Found`,
    '/pl/place/nie-istnieje': `HTTP/2 200\r\n${secure}cache-control: no-cache\r\n\r\n${page}`,
    '/api/health': `HTTP/2 200\r\n${secure}${policy("'self'")}content-type: application/json\r\n\r\n{"status":"ok"}`,
    '/api': `HTTP/2 404\r\n${secure}content-type: application/json; charset=utf-8\r\n\r\n{}`,
    '/api/smoke#Content-Type: application/json#{"smoke":true}': `HTTP/2 404\r\n${secure}content-type: application/json; charset=utf-8\r\n\r\n{}`,
    '/api/status': `HTTP/2 200\r\n${secure}\r\n{"version":"2.4.0","accounts":"on"}`,
    '/api/account': `HTTP/2 401\r\n${secure}cache-control: no-store\r\n\r\n{}`,
    '/api/account/options': `HTTP/2 200\r\n${secure}\r\n{"password":true,"google":true,"github":true}`,
    '/api/auth/sign-out#Origin: https://other.invalid#': `HTTP/2 403\r\n${secure}\r\n{}`,
    [`${START}#Origin: https://x.test#{"lang":"en"}`]: started([oauthCookie]),
    '/api/docs-json': `HTTP/2 200\r\n${secure}content-type: application/json; charset=utf-8\r\n\r\n${docs}`,
    '/api/forecast?lat=999&lon=0': `HTTP/2 400\r\n${secure}content-type: application/json\r\n\r\n{"statusCode":400,"error":"Bad Request","message":"x"}`,
    'redirect/': '301 https://x.test/',
    'redirect/api/health': '301 https://x.test/api/health',
    ...changes
  }
}

const START = '/api/auth/sign-in/google#Content-Type: application/json'
const oauthCookie =
  '__Host-weatherhub.oauth_state=secret-value; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax'
const started = (cookies, { url = 'https%3A%2F%2Fx.test', cache = 'no-store' } = {}) =>
  `HTTP/2 200\r\n${secure}cache-control: ${cache}\r\n` +
  cookies.map((cookie) => `set-cookie: ${cookie}\r\n`).join('') +
  `\r\n{"url":"https://accounts.google.com/auth?redirect_uri=${url}%2Fapi%2Fauth%2Fcallback%2Fgoogle&prompt=x"}`

/**
 * Runs smoke.sh with a fake curl. A response given as an array is served one
 * element per request, the last one from then on. Requests with -H headers
 * or a -d body have their own keys: the path, then `#<header or body>` for each.
 */
function smoke(responses) {
  const dir = mkdtempSync(join(tmpdir(), 'weatherhub-smoke-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'bin'))
  for (const [path, response] of Object.entries(responses)) {
    const list = Array.isArray(response) ? response : [response]
    const key = path.replace(/[^A-Za-z0-9._-]/g, '_')
    writeFileSync(join(dir, `${key}.last`), String(list.length - 1))
    list.forEach((body, i) => writeFileSync(join(dir, `${key}.${i}`), body))
  }
  writeFileSync(
    join(dir, 'bin', 'curl'),
    `#!/usr/bin/env bash
dir=${dir}
url=\${@: -1}
headers=''
prev=''
for arg in "$@"; do
  [[ $prev = -[Hd] ]] && headers+="#$arg"
  prev=$arg
done
if [[ " $* " == *" -w "* ]]; then key=redirect/\${url#http://x.test/}; else key=/\${url#https://x.test/}$headers; fi
key=\${key//[^A-Za-z0-9._-]/_}
n=$(cat "$dir/$key.count" 2> /dev/null || echo 0)
echo $((n + 1)) > "$dir/$key.count"
last=$(cat "$dir/$key.last")
cat "$dir/$key.$((n < last ? n : last))"
`,
    { mode: 0o755 }
  )
  const result = spawnSync('bash', [join(here, 'smoke.sh'), 'https://x.test'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
      SMOKE_ATTEMPTS: '2',
      SMOKE_RETRY_DELAY: '0'
    }
  })
  return { code: result.status, out: result.stdout, err: result.stderr }
}

test('passes a healthy site', () => {
  const result = smoke(site())
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /OK/)
})

test('passes a site with passwords only: Google and GitHub can be switched off', () => {
  const options = '{"password":true,"google":false,"github":false}'
  const changes = { '/api/account/options': `HTTP/2 200\r\n\r\n${options}` }
  const result = smoke(site(changes))
  assert.equal(result.code, 0, result.err)
})

for (const [name, changes, reason] of [
  [
    'a manifest of an unknown type',
    { '/manifest.en.webmanifest': manifest('en', { type: 'text/plain' }) },
    /application\/manifest\+json/
  ],
  [
    'a manifest that may be cached',
    { '/manifest.pl.webmanifest': manifest('pl', { cache: 'max-age=600' }) },
    /no-cache/
  ],
  [
    'the app shell instead of the service worker',
    { '/sw.js': `HTTP/2 200\r\ncontent-type: text/html\r\ncache-control: no-cache\r\n\r\n${page}` },
    /javascript/
  ],
  [
    'a service worker that may be cached',
    { '/sw.js': 'HTTP/2 200\r\ncontent-type: text/javascript\r\n\r\nself' },
    /no-cache/
  ]
]) {
  test(`fails on ${name}`, () => {
    const result = smoke(site(changes))
    assert.notEqual(result.code, 0)
    assert.match(result.err, /check_app failed/)
    assert.match(result.err, reason)
  })
}

for (const [name, changes, reason] of [
  ...['misconfigured', 'off'].map((state) => [
    `accounts that are ${state}`,
    { '/api/status': `HTTP/2 200\r\n\r\n{"accounts":"${state}"}` },
    /accounts are not on/
  ]),
  [
    'an account answer that may be cached',
    { '/api/account': 'HTTP/2 401\r\n\r\n{}' },
    /cache-control: no-store/
  ],
  [
    'a request from another site that goes through',
    { '/api/auth/sign-out#Origin: https://other.invalid#': 'HTTP/2 204\r\n\r\n' },
    /HTTP 403/
  ],
  [
    'an API that cannot say how to sign in',
    { '/api/account/options': 'HTTP/2 500\r\n\r\n{}' },
    /HTTP 200/
  ],
  ...[
    [
      'a way back to another site',
      started([oauthCookie], { url: 'https%3A%2F%2Fy.test' }),
      /x\.test/
    ],
    [
      'a way back to an address that looks alike',
      started([oauthCookie], { url: 'https%3A%2F%2Fx-test' }),
      /the way back is not: .*x\.test/
    ],
    [
      'a cookie whose name is in other case',
      started([oauthCookie.replace('__Host-', '__host-')]),
      /attributes of the cookie __host-/
    ],
    ['a sign-in that may be cached', started([oauthCookie], { cache: 'no-cache' }), /no-store/],
    ['a sign-in without a cookie', started([]), /sets no cookie/],
    [
      'a second cookie of another name',
      started([oauthCookie, oauthCookie.slice(7)]),
      /cookie weatherhub/
    ],
    ...[' HttpOnly;', ' Secure;', ' Path=/;', '; SameSite=Lax'].map((part) => [
      `a cookie without${part.replace(/;/g, '')}`,
      started([oauthCookie.replace(part, '')]),
      /attributes of the cookie __Host-weatherhub\.oauth_state$/m
    ]),
    [
      'a cookie for a whole domain',
      started([`${oauthCookie}; Domain=x.test`]),
      /attributes of the cookie/
    ]
  ].map(([title, response, reason]) => [
    title,
    { [`${START}#Origin: https://x.test#{"lang":"en"}`]: response },
    reason
  ])
]) {
  test(`fails on ${name}`, () => {
    const result = smoke(site(changes))
    assert.notEqual(result.code, 0)
    assert.match(result.err, /check_accounts failed/)
    assert.match(result.err, reason)
    assert.doesNotMatch(result.err, /secret-value/)
  })
}

test('passes a root that serves the redirect page instead of a 302', () => {
  const result = smoke(
    site({ '/': `HTTP/2 200\r\n${secure}cache-control: no-cache\r\n\r\n${rootPage}` })
  )
  assert.equal(result.code, 0, result.err)
})

test('retries a check that fails once', () => {
  const result = smoke(site({ '/api/health': ['HTTP/2 502\r\n\r\nbad', site()['/api/health']] }))
  assert.equal(result.code, 0, result.err)
})

for (const [name, changes, reason] of [
  ['a root that fails', { '/': `HTTP/2 500\r\n${secure}\r\nerror` }, /check_root/],
  [
    'a root that redirects somewhere else',
    { '/': `HTTP/2 302\r\n${secure}location: https://x.test/login\r\n\r\n` },
    /check_root/
  ],
  ['a root that ignores a Polish browser', { [`/#${polish}`]: rootTo('en') }, /check_root.*\/pl\//],
  [
    'a root that ignores the saved choice',
    { [`/#${polish}#Cookie: i18n_redirected=en`]: rootTo('pl') },
    /check_root.*\/en\//
  ],
  [
    'a home page that varies on Cookie',
    {
      '/pl/': `HTTP/2 200\r\n${secure}${deny}cache-control: no-cache\r\nvary: Cookie\r\n\r\n${page}`
    },
    /check_home failed: \/pl\/ varies on Cookie/
  ],
  [
    'a root redirect without Vary',
    { '/': `HTTP/2 302\r\n${secure}location: https://x.test/en/\r\n\r\n` },
    /check_root.*vary/i
  ],
  [
    'a root page without the redirect script',
    { '/': `HTTP/2 200\r\n${secure}cache-control: no-cache\r\n\r\n${page}` },
    /check_root/
  ],
  [
    'a page without HSTS',
    { '/pl/': `HTTP/2 200\r\ncache-control: no-cache\r\n\r\n${page}` },
    /check_home/
  ],
  [
    'a page without a build script',
    { '/pl/': `HTTP/2 200\r\n${secure}${deny}cache-control: no-cache\r\n\r\nx WeatherHub` },
    /no \/_nuxt\/ script/
  ],
  [
    'a page that other sites may frame',
    { '/pl/': `HTTP/2 200\r\n${secure}cache-control: no-cache\r\n\r\n${page}` },
    /check_home.*x-frame-options/
  ],
  [
    'a page without a Content-Security-Policy',
    {
      '/pl/': `HTTP/2 200\r\n${secure}x-frame-options: DENY\r\ncache-control: no-cache\r\n\r\n${page}`
    },
    /check_home failed: expected one Content-Security-Policy/
  ],
  [
    'a policy that does not name the scripts of the pages',
    { '/pl/': site()['/pl/'].replace("'sha256-abc='", '__INLINE_SCRIPTS__') },
    /check_home.*sha256/
  ],
  [
    'Storybook stories with the policy of the pages as well',
    {
      '/storybook/iframe.html': `HTTP/2 200\r\n${secure}${pagePolicy}${sameOrigin}\r\n<div id="storybook-root">`
    },
    /check_storybook failed: expected one Content-Security-Policy/
  ],
  [
    'an API with the policy of the pages',
    { '/api/health': `HTTP/2 200\r\n${secure}${pagePolicy}\r\n{"status":"ok"}` },
    /check_health.*script-src/
  ],
  [
    'a Storybook missing from the release',
    { '/storybook/': `HTTP/2 200\r\n${secure}${sameOrigin}cache-control: no-cache\r\n\r\n${page}` },
    /check_storybook.*sb-manager/
  ],
  [
    'Storybook stories that cannot be framed',
    { '/storybook/iframe.html': `HTTP/2 200\r\n${secure}${deny}\r\n<div id="storybook-root">` },
    /check_storybook.*sameorigin/
  ],
  [
    'Storybook stories sent with DENY as well',
    {
      '/storybook/iframe.html': `HTTP/2 200\r\n${secure}${deny}${sameOrigin}\r\n<div id="storybook-root">`
    },
    /check_storybook failed: iframe.html is sent with DENY as well/
  ],
  [
    'a Storybook index that browsers may keep',
    { '/storybook/index.json': `HTTP/2 200\r\n${secure}${sameOrigin}\r\n{"v":5}` },
    /check_storybook.*cache-control/
  ],
  [
    'a missing Storybook file served as the app',
    { '/storybook/smoke-missing.js': `HTTP/2 200\r\n${secure}\r\n${page}` },
    /check_storybook.*HTTP 404/
  ],
  ['an asset without a long cache', { '/_nuxt/App.js': 'HTTP/2 200\r\n\r\n' }, /check_assets/],
  [
    'a missing asset served as the app',
    { '/_nuxt/smoke-missing.js': `HTTP/2 200\r\n\r\n${page}` },
    /check_assets/
  ],
  [
    'a cached missing asset',
    {
      '/_nuxt/smoke-missing.js': 'HTTP/2 404\r\ncache-control: max-age=31536000, immutable\r\n\r\n'
    },
    /cached as immutable/
  ],
  [
    'a deep link without the app shell',
    { '/pl/place/nie-istnieje': 'HTTP/2 404\r\n\r\n' },
    /check_deep_link/
  ],
  [
    'a cached deep link',
    { '/pl/place/nie-istnieje': `HTTP/2 200\r\n${secure}\r\n${page}` },
    /check_deep_link.*no-cache/
  ],
  [
    'an API response without nosniff',
    {
      '/api/health':
        'HTTP/2 200\r\nstrict-transport-security: max-age=31536000\r\n\r\n{"status":"ok"}'
    },
    /check_health.*nosniff/
  ],
  [
    'an API that is down',
    { '/api/health': 'HTTP/2 503\r\n\r\n{"status":"degraded"}' },
    /check_health/
  ],
  [
    'a bare /api that gets the app shell',
    { '/api': `HTTP/2 200\r\ncontent-type: text/html\r\n\r\n${page}` },
    /check_bare_api/
  ],
  [
    'an API that gets no request with a body',
    { '/api/smoke#Content-Type: application/json#{"smoke":true}': 'HTTP/2 503\r\n\r\n' },
    /check_api_body.*HTTP 404/
  ],
  [
    'docs without the forecast route',
    {
      '/api/docs-json': `HTTP/2 200\r\ncontent-type: application/json\r\n\r\n{"paths":{"/api/places/search":{},"/api/places/{id}":{}}}`
    },
    /check_api_docs.*\/api\/forecast/
  ],
  [
    'docs without the place lookup',
    {
      '/api/docs-json': `HTTP/2 200\r\ncontent-type: application/json\r\n\r\n{"paths":{"/api/forecast":{},"/api/places/search":{}}}`
    },
    /check_api_docs.*\/api\/places\/\{id\}/
  ],
  [
    'docs served as the app shell',
    { '/api/docs-json': `HTTP/2 200\r\ncontent-type: text/html\r\n\r\n${page}` },
    /check_api_docs/
  ],
  [
    'an invalid latitude that is not rejected',
    { '/api/forecast?lat=999&lon=0': 'HTTP/2 200\r\ncontent-type: application/json\r\n\r\n{}' },
    /check_validation.*HTTP 400/
  ],
  ['no HTTPS redirect', { 'redirect/': '200 ' }, /check_https_redirect/],
  [
    'an API that answers without HTTPS',
    { 'redirect/api/health': '200 ' },
    /check_https_redirect.*\/api\/health/
  ]
]) {
  test(`fails on ${name}`, () => {
    const result = smoke(site(changes))
    assert.notEqual(result.code, 0)
    assert.match(result.err, reason)
  })
}
