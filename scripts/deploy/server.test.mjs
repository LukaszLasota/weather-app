// Tests for the deploy scripts. They run the real server/remote.sh,
// server/ensure-api.sh and push.sh against a temporary WEATHERHUB_HOME with
// real node, curl, flock, rsync and tar, and a tiny HTTP server in place of
// the API. A fake `ssh` runs remote.sh the way the forced command does.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { createServer as createHttpServer, get } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { json } from 'node:stream/consumers'

const here = import.meta.dirname
const homes = []
const strangers = []
const temps = []

after(() => {
  for (const home of homes) {
    run(home, 'ensure-api.sh', ['stop'])
    // Whatever a failed test left running.
    spawnSync('pkill', ['-f', '--', `--env-file=${home}/shared/.env`])
    rmSync(home, { recursive: true, force: true })
  }
  for (const child of strangers) child.kill('SIGKILL')
  for (const dir of temps) rmSync(dir, { recursive: true, force: true })
})

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** A server layout as after the one-time setup in docs/deployment.md. */
async function makeHome() {
  const home = mkdtempSync(join(tmpdir(), 'weatherhub-deploy-'))
  homes.push(home)
  const port = await freePort()
  const web = join(home, 'public_html')
  for (const dir of ['bin', 'shared', 'releases', 'relay', 'run', 'public_html'])
    mkdirSync(join(home, dir))
  copyFileSync(join(here, 'server', 'relay', 'app.cjs'), join(home, 'relay', 'app.cjs'))
  for (const script of ['remote.sh', 'ensure-api.sh']) {
    copyFileSync(join(here, 'server', script), join(home, 'bin', script))
  }
  writeFileSync(
    join(home, 'shared', '.env'),
    `PORT=${port}\nDATABASE_URL=mysql://u:p@127.0.0.1:1/db\n`
  )
  writeFileSync(
    join(home, 'shared', 'deploy.conf'),
    `WEB_DIR=${web}\nNODE_BIN=${process.execPath}\n`
  )
  writeFileSync(join(web, '.weatherhub-deploy'), '')
  writeFileSync(join(web, 'left-over.html'), 'old')
  return { home, port, web }
}

/** The proxy rule of the releases from before the relay. */
const PROXY = 'RewriteRule ^api(/.*)?$ http://127.0.0.1:__API_PORT__/api$1 [P,L]\n'

/**
 * A release tarball. `api` replaces the body of dist/main.js, which has
 * `where` to listen and the function `listening` to log the line of main.ts.
 * By default it is an HTTP server that reports `tag` from /api/health. It
 * exits at start while run/refuse-<tag> exists, and answers 500 while
 * run/broken-<its pid> exists. `onPort` makes a release from before the relay.
 */
function makeRelease(tag, { api, files, onPort } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'weatherhub-release-'))
  try {
    mkdirSync(join(dir, 'api', 'dist'), { recursive: true })
    mkdirSync(join(dir, 'web', '_nuxt'), { recursive: true })
    const server = `
      import http from 'node:http'
      import { appendFileSync, existsSync } from 'node:fs'
      const run = (name) => new URL('../../../../run/' + name, import.meta.url)
      appendFileSync(run('events'), 'start ${tag}\\n')
      if (existsSync(run('refuse-${tag}'))) process.exit(1)
      http
        .createServer((req, res) => {
          if (existsSync(run('broken-' + process.pid))) return res.writeHead(500).end()
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ status: 'ok', tag: '${tag}' }))
        })
        .listen(where, listening)
      process.on('SIGTERM', () => process.exit(0))`
    writeFileSync(
      join(dir, 'api', 'dist', 'main.js'),
      `const { API_SOCKET, PORT } = process.env
      const where = API_SOCKET ? { path: API_SOCKET } : { port: Number(PORT), host: '127.0.0.1' }
      const address = API_SOCKET || '127.0.0.1:' + PORT
      const listening = () => console.log('Listening on ' + address + ' (pid ' + process.pid + ')')
      ${api ?? server}\n`
    )
    // Records that it ran, whether it got shared/.env and the API's heap flags,
    // and fails like migrate.js while run/fail-migrate exists.
    writeFileSync(
      join(dir, 'api', 'dist', 'migrate.js'),
      `import { appendFileSync, existsSync } from 'node:fs'
      const run = (name) => new URL('../../../../run/' + name, import.meta.url)
      const flags = process.execArgv.filter((arg) => arg.startsWith('--max')).join(',')
      appendFileSync(run('events'), 'migrate ${tag} ' + (process.env.DATABASE_URL ? 'env ' : '') + flags + '\\n')
      if (existsSync(run('fail-migrate'))) {
        console.log('migrate: failed (ER_TEST)')
        process.exit(1)
      }
      console.log('migrate: done')\n`
    )
    writeFileSync(join(dir, 'api', 'package.json'), '{"type":"module"}\n')
    // Same size for every tag, like two builds that differ in content only.
    writeFileSync(join(dir, 'web', 'index.html'), `<title>WeatherHub ${tag}</title>`)
    writeFileSync(join(dir, 'web', '200.html'), `<title>WeatherHub ${tag}</title>`)
    writeFileSync(join(dir, 'web', '_nuxt', `${tag}.js`), '')
    if (onPort) {
      writeFileSync(join(dir, 'web', '.htaccess'), PROXY)
    } else {
      copyFileSync(join(here, 'htaccess'), join(dir, 'web', '.htaccess'))
      mkdirSync(join(dir, 'web', 'api'))
      copyFileSync(join(here, 'htaccess-api'), join(dir, 'web', 'api', '.htaccess'))
    }
    for (const [name, content] of Object.entries(files ?? {})) {
      if (content === null) rmSync(join(dir, name))
      else writeFileSync(join(dir, name), content)
    }
    // Extra top-level files go into the tarball too.
    const extra = Object.entries(files ?? {})
      .filter(([name, content]) => !name.includes('/') && content !== null)
      .map(([name]) => name)
    return spawnSync('tar', ['-czf', '-', '-C', dir, 'api', 'web', ...extra]).stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function run(home, script, args, { input, env } = {}) {
  const result = spawnSync('bash', [join(home, 'bin', script), ...args], {
    input,
    encoding: 'utf8',
    env: { ...process.env, WEATHERHUB_HOME: home, WEATHERHUB_START_TIMEOUT: '10', ...env }
  })
  return { code: result.status, out: result.stdout, err: result.stderr }
}

const commit = (n) => createHash('sha1').update(String(n)).digest('hex')

function deploy(home, tag, n, options) {
  return run(home, 'remote.sh', ['deploy', commit(n)], {
    input: makeRelease(tag, options),
    env: options?.env
  })
}

/** Like deploy(), without blocking this process. */
async function deployLater(home, tag, n) {
  const child = spawn('bash', [join(home, 'bin', 'remote.sh'), 'deploy', commit(n)], {
    env: { ...process.env, WEATHERHUB_HOME: home, WEATHERHUB_START_TIMEOUT: '10' },
    stdio: ['pipe', 'ignore', 'pipe']
  })
  child.stdin.end(makeRelease(tag))
  let err = ''
  child.stderr.on('data', (chunk) => (err += chunk))
  const code = await new Promise((resolve) => child.on('close', resolve))
  return { code, err }
}

/** A deploy that passed smoke.sh, as push.sh records it. */
function deployChecked(home, tag, n, options) {
  const result = deploy(home, tag, n, options)
  assert.equal(result.code, 0, result.err)
  const id = result.out.match(/^deployed (\S+)$/m)[1]
  assert.equal(run(home, 'remote.sh', ['confirm', id]).code, 0)
  return id
}

const statusOf = (home) => run(home, 'remote.sh', ['status']).out

const socketOf = (home) => join(home, 'run', 'api.sock')

/** Who answers /api/health on the socket; rejects when no one does. */
async function healthTag(home) {
  const answer = await new Promise((resolve, reject) =>
    get({ socketPath: socketOf(home), path: '/api/health', agent: false }, resolve).on(
      'error',
      reject
    )
  )
  return (await json(answer)).tag
}

/** The same on the port, where a release from before the relay listens. */
async function portTag(port) {
  const response = await fetch(`http://127.0.0.1:${port}/api/health`)
  return (await response.json()).tag
}

const releases = (home) =>
  readdirSync(join(home, 'releases')).filter((name) => !name.startsWith('.'))
const pid = (home) => Number(readFileSync(join(home, 'run', 'api.pid'), 'utf8'))
const page = (web) => readFileSync(join(web, 'index.html'), 'utf8')
/** What the fake migrate.js and API recorded, oldest first; empties the record. */
function takeEvents(home) {
  const file = join(home, 'run', 'events')
  const events = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []
  rmSync(file, { force: true })
  return events
}
const apiProcesses = (home) =>
  spawnSync('pgrep', ['-f', '--', `--env-file=${home}/shared/.env`], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean)

/** Holds a lock file until the returned function is called. */
function holdLock(file) {
  const holder = spawn('flock', [file, 'sleep', '30'])
  strangers.push(holder)
  return () => holder.kill('SIGKILL')
}

async function waitFor(condition) {
  for (let i = 0; i < 50; i++) {
    if (await condition()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('timed out')
}

test('deploy starts the API, publishes the front with the way to it and keeps the marker', async () => {
  const { home, web } = await makeHome()
  mkdirSync(join(web, 'cgi-bin'))
  mkdirSync(join(web, '.well-known', 'acme-challenge'), { recursive: true })
  writeFileSync(join(web, '.well-known', 'acme-challenge', 'token'), 'x')
  const result = deploy(home, 'A', 1)
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^deployed \d{8}T\d{6}\.\d{3}Z-[0-9a-f]{40}$/m)
  assert.equal(await healthTag(home), 'A')
  assert.match(page(web), /WeatherHub A/)
  const way = readFileSync(join(web, 'api', '.htaccess'), 'utf8')
  assert.match(way, new RegExp(`^PassengerAppRoot "${home}/relay"$`, 'm'))
  assert.match(way, new RegExp(`^PassengerNodejs "${process.execPath}"$`, 'm'))
  assert.doesNotMatch(way, /__/)
  assert.doesNotMatch(readFileSync(join(web, '.htaccess'), 'utf8'), /127\.0\.0\.1|\[P/)
  // LiteSpeed reads them as another user; the socket is for this account only.
  assert.equal(statSync(join(web, 'api')).mode & 0o777, 0o755)
  assert.equal(statSync(join(web, 'api', '.htaccess')).mode & 0o777, 0o644)
  assert.equal(statSync(join(home, 'run')).mode & 0o777, 0o700)
  assert.equal(statSync(socketOf(home)).mode & 0o077, 0)
  assert.ok(existsSync(join(web, '.weatherhub-deploy')))
  assert.ok(existsSync(join(web, 'cgi-bin')))
  assert.ok(existsSync(join(web, '.well-known', 'acme-challenge', 'token')))
  assert.ok(!existsSync(join(web, 'left-over.html')))
  assert.equal(statSync(join(web, 'index.html')).mode & 0o777, 0o644)
  assert.match(readlinkSync(join(home, 'current')), /^releases\//)
})

test('a second deploy publishes its front and replaces the API', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  assert.equal(deploy(home, 'B', 2).code, 0)
  assert.equal(await healthTag(home), 'B')
  assert.match(page(web), /WeatherHub B/)
  assert.ok(!existsSync(join(web, '_nuxt', 'A.js')))
  assert.notEqual(pid(home), first)
  assert.deepEqual(apiProcesses(home), [String(pid(home))])
})

test('the API process does not keep the deploy or ensure-api lock', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  for (const lock of ['deploy.lock', 'ensure-api.lock']) {
    const probe = spawnSync('flock', ['-n', join(home, 'run', lock), 'true'])
    assert.equal(probe.status, 0, `${lock} is still held`)
  }
})

test('a release whose API does not start leaves the previous release running', async () => {
  const { home, web } = await makeHome()
  deployChecked(home, 'A', 1)
  const before = releases(home)
  const result = deploy(home, 'B', 2, { api: 'process.exit(1)' })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /did not start/)
  assert.equal(await healthTag(home), 'A')
  assert.match(page(web), /WeatherHub A/)
  assert.deepEqual(releases(home), before)
  assert.ok(!existsSync(join(home, 'previous')))
  // The restore may not have finished cleanly: the next push deploys again.
  assert.match(statusOf(home), /^checked: no$/m)
})

test('a start counts only when the API logs that it listens', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  // Answers /api/health like a stranger would, but never logs the line.
  const silent = `
    import http from 'node:http'
    http.createServer((req, res) => res.end('{"status":"ok","tag":"silent"}')).listen(where)`
  const result = deploy(home, 'B', 2, { api: silent, env: { WEATHERHUB_START_TIMEOUT: '2' } })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /did not start listening/)
  assert.equal(await healthTag(home), 'A')
  assert.deepEqual(apiProcesses(home), [String(pid(home))])
})

test('the first release failing leaves nothing behind', async () => {
  const { home, web } = await makeHome()
  const result = deploy(home, 'A', 1, { api: 'process.exit(1)' })
  assert.notEqual(result.code, 0)
  assert.ok(!existsSync(join(home, 'current')))
  assert.deepEqual(releases(home), [])
  assert.ok(existsSync(join(web, 'left-over.html')))
})

test('a front that fails to publish brings back the previous API and front', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  // An rsync that copies everything, then fails once, like a publish that
  // breaks half-way.
  const bin = join(home, 'fake-bin')
  mkdirSync(bin)
  const flag = join(home, 'run', 'rsync-fails')
  const realRsync = execFileSync('bash', ['-c', 'command -v rsync'], { encoding: 'utf8' }).trim()
  writeFileSync(
    join(bin, 'rsync'),
    `#!/usr/bin/env bash\n${realRsync} "$@" || exit\n` +
      `[ -e ${flag} ] || exit 0\nrm -f ${flag}\nexit 23\n`,
    { mode: 0o755 }
  )
  writeFileSync(flag, '')
  const result = deploy(home, 'B', 2, { env: { PATH: `${bin}:${process.env.PATH}` } })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /could not publish the new front/)
  assert.ok(!existsSync(flag), 'the publish did not run')
  assert.equal(await healthTag(home), 'A')
  assert.match(page(web), /WeatherHub A/)
  assert.ok(!existsSync(join(web, '_nuxt', 'B.js')))
  assert.equal(releases(home).length, 1)
})

test('rollback goes back once to the previous release', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(deploy(home, 'B', 2).code, 0)
  assert.match(page(web), /WeatherHub B/)
  const result = run(home, 'remote.sh', ['rollback'])
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(home), 'A')
  assert.match(page(web), /WeatherHub A/)
  assert.equal(releases(home).length, 1)
  const again = run(home, 'remote.sh', ['rollback'])
  assert.notEqual(again.code, 0)
  assert.match(again.err, /no previous release/)
})

test('a rollback whose API does not start keeps the current release', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(deploy(home, 'B', 2).code, 0)
  const current = readlinkSync(join(home, 'current'))
  writeFileSync(join(home, 'run', 'refuse-A'), '')
  const result = run(home, 'remote.sh', ['rollback'])
  assert.notEqual(result.code, 0)
  assert.match(result.err, /previous release did not start/)
  assert.equal(readlinkSync(join(home, 'current')), current)
  assert.equal(await healthTag(home), 'B')
  assert.match(page(web), /WeatherHub B/)
})

test('keeps the three newest releases and always the current one', async () => {
  const { home } = await makeHome()
  // Release ids start with the time, and their order tells which are the newest.
  // The test has a clock of its own: `date` of Ubuntu 26.04 (uutils 0.10) drops
  // the leading zeros of %3N, so .007 becomes .708 and sorts after .650.
  const clock = join(home, 'clock')
  mkdirSync(clock)
  const at = (n) => {
    const time = `20260101T00000${n}.000Z`
    writeFileSync(join(clock, 'date'), `#!/bin/sh\necho ${time}\n`, { mode: 0o755 })
    return { env: { PATH: `${clock}:${process.env.PATH}` } }
  }
  for (let n = 1; n <= 5; n++) deployChecked(home, `R${n}`, n, at(n))
  let kept = releases(home)
  assert.deepEqual(
    kept.toSorted(),
    [3, 4, 5].map((n) => `20260101T00000${n}.000Z-${commit(n)}`)
  )
  assert.equal(await healthTag(home), 'R5')
  // Releases dated later than the current one (a clock that went back).
  for (const n of [7, 8, 9]) {
    mkdirSync(join(home, 'releases', `20991231T000000.00${n}Z-${commit(n)}`))
  }
  deployChecked(home, 'R6', 6, at(6))
  kept = releases(home)
  assert.ok(
    kept.some((id) => id.endsWith(commit(6))),
    'the current release was pruned'
  )
  assert.ok(
    kept.some((id) => id.endsWith(commit(5))),
    'the previous release was pruned'
  )
  assert.equal(await healthTag(home), 'R6')
})

test('refuses a WEB_DIR without the marker and starts nothing', async () => {
  const { home, web } = await makeHome()
  rmSync(join(web, '.weatherhub-deploy'))
  const result = deploy(home, 'A', 1)
  assert.notEqual(result.code, 0)
  assert.match(result.err, /marker/)
  assert.ok(!existsSync(join(home, 'logs', 'api.log')), 'the API was started')
  assert.ok(!existsSync(join(home, 'current')))
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
  assert.ok(existsSync(join(web, 'left-over.html')))
})

test('rejects a bad release name, an oversized upload and an incomplete release', async () => {
  const { home } = await makeHome()
  const name = run(home, 'remote.sh', ['deploy', 'main;rm'], { input: makeRelease('A') })
  assert.match(name.err, /commit hash/)
  const big = deploy(home, 'A', 1, { env: { WEATHERHUB_MAX_UPLOAD_BYTES: '100' } })
  assert.match(big.err, /larger than 100 bytes/)
  const incomplete = deploy(home, 'A', 2, { files: { 'web/200.html': null } })
  assert.match(incomplete.err, /no web\/200.html/)
  const noMigrate = deploy(home, 'A', 4, { files: { 'api/dist/migrate.js': null } })
  assert.match(noMigrate.err, /no api\/dist\/migrate.js/)
  const garbage = run(home, 'remote.sh', ['deploy', commit(3)], { input: 'not a tarball' })
  assert.match(garbage.err, /not a valid tarball/)
  for (const result of [name, big, incomplete, noMigrate, garbage]) assert.notEqual(result.code, 0)
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
})

test('a deploy waits for the deploy lock and gives up', async () => {
  const { home } = await makeHome()
  const release = holdLock(join(home, 'run', 'deploy.lock'))
  const result = deploy(home, 'A', 1, { env: { WEATHERHUB_LOCK_WAIT: '1' } })
  release()
  assert.notEqual(result.code, 0)
  assert.match(result.err, /another deploy is running/)
  assert.ok(!existsSync(join(home, 'current')))
})

test('the forced command takes its words from SSH_ORIGINAL_COMMAND only', async () => {
  const { home } = await makeHome()
  const status = (command) =>
    spawnSync('bash', [join(home, 'bin', 'remote.sh')], {
      encoding: 'utf8',
      env: { ...process.env, WEATHERHUB_HOME: home, SSH_ORIGINAL_COMMAND: command }
    })
  for (const command of ['status', 'weatherhub/bin/remote.sh status']) {
    const result = status(command)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /^release: none$/m)
    assert.match(result.stdout, /^checked: no$/m)
  }
  for (const command of [
    '',
    'sh -c id',
    'status; id',
    'deploy',
    '$(id)',
    'rollback x',
    'confirm',
    'confirm ../x',
    'restart now'
  ]) {
    const result = status(command)
    assert.notEqual(result.status, 0, command)
    assert.doesNotMatch(result.stdout, /uid=/)
  }
})

test('status sees the cron line through the forced command', async () => {
  const { home } = await makeHome()
  const bin = join(home, 'fake-bin')
  mkdirSync(bin)
  // Like CloudLinux's crontab wrapper, which fails under a forced command.
  writeFileSync(
    join(bin, 'crontab'),
    '#!/usr/bin/env bash\n[ -z "${SSH_ORIGINAL_COMMAND+x}" ] || { echo "Invalid argument" >&2; exit 1; }\n' +
      `echo '* * * * * ${home}/bin/ensure-api.sh check >/dev/null 2>&1'\n`,
    { mode: 0o755 }
  )
  const result = spawnSync('bash', [join(home, 'bin', 'remote.sh')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      WEATHERHUB_HOME: home,
      SSH_ORIGINAL_COMMAND: 'weatherhub/bin/remote.sh status'
    }
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /^cron: present$/m)
})

test('version prints the checksums push.sh compares with the repo', async () => {
  const { home } = await makeHome()
  const result = run(home, 'remote.sh', ['version'])
  const local = spawnSync('sha256sum', ['remote.sh', 'ensure-api.sh', 'relay/app.cjs'], {
    cwd: join(here, 'server'),
    encoding: 'utf8'
  })
  assert.equal(result.out, local.stdout)
  // Before the relay is installed: another answer, so push.sh asks for it.
  rmSync(join(home, 'relay'), { recursive: true })
  const without = run(home, 'remote.sh', ['version'])
  assert.equal(without.code, 0, without.err)
  assert.equal(without.out.split('\n').length, 3)
})

test('check starts the API again after it died', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  process.kill(first, 'SIGKILL')
  await waitFor(() => apiProcesses(home).length === 0)
  const result = run(home, 'ensure-api.sh', ['check'])
  assert.equal(result.code, 0, result.err)
  assert.notEqual(pid(home), first)
  assert.equal(await healthTag(home), 'A')
})

test('check finds the running API without its PID file and starts no second one', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  rmSync(join(home, 'run', 'api.pid'))
  assert.equal(run(home, 'ensure-api.sh', ['check']).code, 0)
  assert.equal(pid(home), first)
  assert.deepEqual(apiProcesses(home), [String(first)])
})

test('check restarts the API after three checks without an answer', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  writeFileSync(join(home, 'run', `broken-${first}`), '')
  for (const failures of ['1', '2']) {
    assert.equal(run(home, 'ensure-api.sh', ['check']).code, 0)
    assert.equal(pid(home), first)
    assert.equal(readFileSync(join(home, 'run', 'api.failures'), 'utf8').trim(), failures)
  }
  const result = run(home, 'ensure-api.sh', ['check'])
  assert.equal(result.code, 0, result.err)
  assert.notEqual(pid(home), first)
  assert.equal(await healthTag(home), 'A')
  assert.ok(!existsSync(join(home, 'run', 'api.failures')))
  assert.match(readFileSync(join(home, 'logs', 'api.log'), 'utf8'), /did not answer 3 times/)
})

test('check restarts the API when it uses more memory than allowed', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  const result = run(home, 'ensure-api.sh', ['check'], { env: { WEATHERHUB_MAX_RSS_KB: '1' } })
  assert.equal(result.code, 0, result.err)
  assert.notEqual(pid(home), first)
  assert.equal(await healthTag(home), 'A')
  assert.match(readFileSync(join(home, 'logs', 'api.log'), 'utf8'), /over 1 kB, restarting/)
})

test('check starts the API again when it dies during the check', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  const bin = join(home, 'fake-ps')
  mkdirSync(bin)
  // The API dies between ensure-api finding it and reading its memory use.
  writeFileSync(
    join(bin, 'ps'),
    `#!/usr/bin/env bash
real=$(PATH=/usr/bin:/bin command -v ps)
if [ "$1 $2 $3" = "-o rss= -p" ]; then
  kill -KILL "$4"
  # Gone, or a zombie where nothing reaps orphans (a container without an init).
  for _ in $(seq 50); do
    state=$("$real" -o stat= -p "$4") || break
    [[ $state != Z* ]] || break
    sleep 0.1
  done
  exit 1
fi
exec "$real" "$@"
`,
    { mode: 0o755 }
  )
  const result = run(home, 'ensure-api.sh', ['check'], {
    env: { PATH: `${bin}:${process.env.PATH}` }
  })
  assert.equal(result.code, 0, result.err)
  assert.notEqual(pid(home), first)
  assert.equal(await healthTag(home), 'A')
  assert.match(readFileSync(join(home, 'logs', 'api.log'), 'utf8'), /API is not running/)
})

test('check does nothing while another ensure-api run holds the lock', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(run(home, 'ensure-api.sh', ['stop']).code, 0)
  const release = holdLock(join(home, 'run', 'ensure-api.lock'))
  const result = run(home, 'ensure-api.sh', ['check'])
  release()
  assert.equal(result.code, 0, result.err)
  assert.deepEqual(apiProcesses(home), [])
})

test('check never starts the API while another process answers on the port', async () => {
  const { home, port } = await makeHome()
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  assert.equal(run(home, 'ensure-api.sh', ['stop']).code, 0)
  const stranger = spawn(process.execPath, [
    '-e',
    `require('node:http').createServer((q, s) => s.end('{"tag":"stranger"}')).listen(${port}, '127.0.0.1')`
  ])
  strangers.push(stranger)
  await waitFor(() => portTag(port).catch(() => null))
  const result = run(home, 'ensure-api.sh', ['check'])
  assert.notEqual(result.code, 0)
  assert.match(result.err, /not from our process/)
  assert.deepEqual(apiProcesses(home), [])
  assert.equal(await portTag(port), 'stranger')
  stranger.kill('SIGKILL')
})

test('check rotates the log above the size limit', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const log = join(home, 'logs', 'api.log')
  writeFileSync(log, 'x'.repeat(500))
  const result = run(home, 'ensure-api.sh', ['check'], {
    env: { WEATHERHUB_MAX_LOG_BYTES: '100' }
  })
  assert.equal(result.code, 0, result.err)
  assert.equal(readFileSync(`${log}.1`, 'utf8').length, 500)
  assert.ok(statSync(log).size < 100)
})

test('a failed .htaccess write brings back the previous release', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  for (const file of [join(web, '.htaccess'), join(web, 'api', '.htaccess')]) {
    const before = readFileSync(file, 'utf8')
    mkdirSync(`${file}.new`)
    const result = deploy(home, 'B', 2)
    assert.notEqual(result.code, 0)
    assert.match(result.err, /could not publish the new front/)
    // Never the template, not even for a moment: LiteSpeed would act on it.
    assert.equal(readFileSync(file, 'utf8'), before)
    assert.equal(await healthTag(home), 'A')
    rmSync(`${file}.new`, { recursive: true })
  }
  assert.equal(deploy(home, 'C', 3).code, 0)
  assert.equal(await healthTag(home), 'C')
})

test('restart moves the API and the proxy rule to a new PORT', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  const next = await freePort()
  writeFileSync(
    join(home, 'shared', '.env'),
    `PORT=${next}\nDATABASE_URL=mysql://u:p@127.0.0.1:1/db\n`
  )
  const result = run(home, 'remote.sh', ['restart'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^restarted /m)
  assert.ok(readFileSync(join(web, '.htaccess'), 'utf8').includes(`127.0.0.1:${next}/api$1`))
  assert.equal(await portTag(next), 'A')
  assert.equal(apiProcesses(home).length, 1)
})

test('the way from the port to the socket and back takes the proxy rule along', async () => {
  const { home, port, web } = await makeHome()
  const rules = () => readFileSync(join(web, '.htaccess'), 'utf8')
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  assert.ok(rules().includes(`http://127.0.0.1:${port}/api$1 [P,L]`))
  assert.ok(!existsSync(join(web, 'api')))

  const moved = deploy(home, 'B', 2)
  assert.equal(moved.code, 0, moved.err)
  assert.equal(await healthTag(home), 'B')
  await assert.rejects(portTag(port), 'the port is still open')
  assert.ok(!rules().includes('127.0.0.1'))
  assert.ok(existsSync(join(web, 'api', '.htaccess')))

  // As after a red smoke test: the old release answers on the port again.
  const back = run(home, 'remote.sh', ['rollback'])
  assert.equal(back.code, 0, back.err)
  assert.equal(await portTag(port), 'A')
  await assert.rejects(healthTag(home), 'the socket is still open')
  assert.ok(rules().includes(`http://127.0.0.1:${port}/api$1 [P,L]`))
  assert.ok(!existsSync(join(web, 'api')))
  assert.deepEqual(apiProcesses(home), [String(pid(home))])
})

test('a release for the socket that does not start brings the port back', async () => {
  const { home, port, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  const result = deploy(home, 'B', 2, { api: 'process.exit(1)' })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /did not start/)
  assert.equal(await portTag(port), 'A')
  assert.ok(!existsSync(join(web, 'api')))
  assert.ok(readFileSync(join(web, '.htaccess'), 'utf8').includes(`127.0.0.1:${port}`))
})

test('the API starts again over the socket file of a killed one', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  process.kill(pid(home), 'SIGKILL')
  await waitFor(() => apiProcesses(home).length === 0)
  assert.ok(existsSync(socketOf(home)), 'nothing was left behind')
  const result = run(home, 'ensure-api.sh', ['restart'])
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(home), 'A')
})

test('a stranger on the port does not disturb an API on the socket', async () => {
  const { home, port } = await makeHome()
  const stranger = createHttpServer((_req, res) => res.end('{"tag":"stranger"}'))
  await new Promise((resolve) => stranger.listen(port, '127.0.0.1', resolve))
  try {
    // In a process of its own: the stranger answers from this one.
    const deployed = await deployLater(home, 'A', 1)
    assert.equal(deployed.code, 0, deployed.err)
    assert.equal(await healthTag(home), 'A')
    assert.equal(await portTag(port), 'stranger')
  } finally {
    stranger.close().closeAllConnections()
  }
})

test('refuses a release for the socket while the relay is not installed', async () => {
  const { home, port } = await makeHome()
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  rmSync(join(home, 'relay'), { recursive: true })
  const result = deploy(home, 'B', 2)
  assert.notEqual(result.code, 0)
  assert.match(result.err, /no relay\/app\.cjs; run install-server\.sh first/)
  assert.equal(await portTag(port), 'A')
  assert.equal(releases(home).length, 1)
})

test('a deploy is refused before the upload when PORT is out of range', async () => {
  const { home, web } = await makeHome()
  writeFileSync(join(home, 'shared', '.env'), 'PORT=80\nDATABASE_URL=mysql://u:p@127.0.0.1:1/db\n')
  const result = deploy(home, 'A', 1)
  assert.notEqual(result.code, 0)
  assert.match(result.err, /^remote: PORT in shared\/.env must be a number from 1024 to 65535/m)
  assert.ok(!existsSync(join(home, 'logs')), 'the API was started')
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
  assert.ok(existsSync(join(web, 'left-over.html')))
})

test('a deploy is refused before the upload when a path could break the .htaccess', async () => {
  const { home, web } = await makeHome()
  writeFileSync(join(home, 'shared', 'deploy.conf'), `WEB_DIR=${web}\nNODE_BIN=/opt/no"de|x\n`)
  const result = deploy(home, 'A', 1)
  assert.notEqual(result.code, 0)
  assert.match(result.err, /^remote: unexpected characters in the path/m)
  assert.ok(!existsSync(join(home, 'logs')), 'the API was started')
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
})

test('no .htaccess is published without the path of node', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const file = join(web, 'api', '.htaccess')
  const before = readFileSync(file, 'utf8')
  // NODE_BIN goes missing after the checks at the start of the deploy.
  const api = `
    import http from 'node:http'
    import { writeFileSync } from 'node:fs'
    http.createServer((_req, res) => res.end('{"status":"ok"}')).listen(where, () => {
      writeFileSync(${JSON.stringify(join(home, 'shared', 'deploy.conf'))}, ${JSON.stringify(`WEB_DIR=${web}\n`)})
      listening()
    })
    process.on('SIGTERM', () => process.exit(0))`
  const result = deploy(home, 'B', 2, { api })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /NODE_BIN is not set/)
  assert.match(result.err, /could not publish the new front/)
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('install-server.sh installs a script only when it arrived whole', () => {
  const home = mkdtempSync(join(tmpdir(), 'weatherhub-install-'))
  temps.push(home)
  const bin = join(home, '.fake-bin')
  mkdirSync(bin)
  // Runs the command in $home, with stdin cut to FAKE_TRUNCATE bytes.
  writeFileSync(
    join(bin, 'ssh'),
    '#!/usr/bin/env bash\ncd "$FAKE_HOME" && head -c "${FAKE_TRUNCATE:-1000000000}" | bash -c "${@: -1}"\n',
    { mode: 0o755 }
  )
  const install = (env = {}) =>
    spawnSync('bash', [join(here, 'install-server.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        FAKE_HOME: home,
        HOME: home,
        SSH_HOST: 'host',
        SSH_PORT: '22',
        SSH_USER: 'user',
        ...env
      }
    })
  const installed = (file) => readFileSync(join(home, 'weatherhub', file), 'utf8')
  const source = (file) => readFileSync(join(here, 'server', file), 'utf8')
  const allInstalled = () => {
    for (const script of ['remote.sh', 'ensure-api.sh'])
      assert.equal(installed(`bin/${script}`), source(script))
    assert.equal(installed('relay/app.cjs'), source('relay/app.cjs'))
  }
  const first = install()
  assert.equal(first.status, 0, first.stderr)
  allInstalled()
  // What push.sh compares with the repo.
  assert.match(first.stdout, /^[0-9a-f]{64} {2}relay\/app\.cjs$/m)
  assert.equal(statSync(join(home, 'weatherhub', 'bin', 'remote.sh')).mode & 0o777, 0o700)
  const cut = install({ FAKE_TRUNCATE: '100' })
  assert.notEqual(cut.status, 0)
  allInstalled()
})

test('install-server.sh stops the relay that runs the old file, and nothing else', async () => {
  const home = mkdtempSync(join(tmpdir(), 'weatherhub-install-'))
  temps.push(home)
  const bin = join(home, '.fake-bin')
  mkdirSync(bin)
  writeFileSync(
    join(bin, 'ssh'),
    '#!/usr/bin/env bash\ncd "$FAKE_HOME" && exec bash -c "${@: -1}"\n',
    { mode: 0o755 }
  )
  // LiteSpeed names a process after the directory of its app.
  const named = async (title) => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        'process.title = process.argv[1]; process.stdin.on("data", () => console.log("here")); console.log("up")',
        title
      ],
      { stdio: ['pipe', 'pipe', 'ignore'] }
    )
    strangers.push(child)
    await once(child.stdout, 'data')
    return child
  }
  const ours = await named(`lsnode:${home}/weatherhub/relay/`)
  const other = await named(`lsnode:${home}/another-app/`)
  const stopped = once(ours, 'exit')
  const result = spawnSync('bash', [join(here, 'install-server.sh')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      FAKE_HOME: home,
      HOME: home,
      SSH_HOST: 'host',
      SSH_PORT: '22',
      SSH_USER: 'user'
    }
  })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(await stopped, [null, 'SIGTERM'])
  // Its exit could be reported later, so it has to answer.
  const answer = Promise.race([
    once(other.stdout, 'data').then(([data]) => String(data).trim()),
    once(other, 'exit').then(() => 'stopped')
  ])
  other.stdin.on('error', () => {})
  other.stdin.write('?')
  assert.equal(await answer, 'here')
})

test('only the current release can be confirmed, and status reports it', async () => {
  const { home } = await makeHome()
  const a = deployChecked(home, 'A', 1)
  assert.match(statusOf(home), /^checked: yes$/m)
  assert.equal(deploy(home, 'B', 2).code, 0)
  assert.match(statusOf(home), /^checked: no$/m)
  const result = run(home, 'remote.sh', ['confirm', a])
  assert.notEqual(result.code, 0)
  assert.match(result.err, /is not the current release/)
  assert.match(statusOf(home), /^checked: no$/m)
})

test('a rollback that does not finish leaves nothing checked', async () => {
  const { home, web } = await makeHome()
  deployChecked(home, 'A', 1)
  assert.equal(deploy(home, 'B', 2).code, 0)
  mkdirSync(join(web, '.htaccess.new'))
  const result = run(home, 'remote.sh', ['rollback'])
  assert.notEqual(result.code, 0)
  assert.match(result.err, /could not publish the previous front/)
  assert.equal(await healthTag(home), 'A')
  assert.match(statusOf(home), /^checked: no$/m)
})

test('a release that never passed smoke.sh is no rollback target', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  // B fails smoke.sh and its rollback never happens; B again, then a fix C.
  assert.equal(deploy(home, 'B', 2).code, 0)
  assert.equal(deploy(home, 'B2', 2).code, 0)
  assert.equal(deploy(home, 'C', 3).code, 0)
  const result = run(home, 'remote.sh', ['rollback'])
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(home), 'A')
})

test('a restored release stays the rollback target', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  deployChecked(home, 'B', 2)
  // C does not start: B comes back and is no longer `checked`.
  assert.notEqual(deploy(home, 'C', 3, { api: 'process.exit(1)' }).code, 0)
  // D fails smoke.sh: the rollback returns to B, not to A.
  assert.equal(deploy(home, 'D', 4).code, 0)
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(await healthTag(home), 'B')
})

test('a restarted release stays the rollback target', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  deployChecked(home, 'B', 2)
  assert.equal(run(home, 'remote.sh', ['restart']).code, 0)
  assert.equal(deploy(home, 'C', 3).code, 0)
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(await healthTag(home), 'B')
})

test('a release kept by a failed rollback stays the rollback target', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  deployChecked(home, 'B', 2)
  // A no longer starts: the rollback keeps B.
  writeFileSync(join(home, 'run', 'refuse-A'), '')
  assert.notEqual(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(await healthTag(home), 'B')
  // C fails smoke.sh: the rollback returns to B.
  assert.equal(deploy(home, 'C', 3).code, 0)
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(await healthTag(home), 'B')
})

test('a release confirmed by older scripts, without the marker, counts as passed', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(deploy(home, 'B', 2).code, 0)
  // Older scripts wrote only `checked`.
  writeFileSync(
    join(home, 'checked'),
    `${readlinkSync(join(home, 'current')).replace('releases/', '')}\n`
  )
  assert.equal(deploy(home, 'C', 3).code, 0)
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(await healthTag(home), 'B')
})

test('a release cannot bring its own passed marker', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  // B ships .passed, fails smoke.sh and is never confirmed; C follows.
  const result = run(home, 'remote.sh', ['deploy', commit(2)], {
    input: makeRelease('B', { files: { '.passed': '' } })
  })
  assert.equal(result.code, 0, result.err)
  assert.equal(deploy(home, 'C', 3).code, 0)
  assert.match(readFileSync(join(home, 'previous'), 'utf8'), new RegExp(commit(1)))
})

test('a start survives a lot of output after the listening line', async () => {
  const { home } = await makeHome()
  const chatty = `
    import http from 'node:http'
    http
      .createServer((req, res) => res.end('{"status":"ok","tag":"chatty"}'))
      .listen(where, () => {
        listening()
        for (let i = 0; i < 4000; i++) console.log('x'.repeat(100))
      })
    process.on('SIGTERM', () => process.exit(0))`
  const result = deploy(home, 'A', 1, { api: chatty })
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(home), 'chatty')
})

test('the API ignores the address in the environment that starts it', async () => {
  const { home, port } = await makeHome()
  const env = { PORT: String(await freePort()), API_SOCKET: '/nowhere', NODE_OPTIONS: '--bogus' }
  const old = deploy(home, 'A', 1, { onPort: true, env })
  assert.equal(old.code, 0, old.err)
  assert.equal(await portTag(port), 'A')
  const result = deploy(home, 'B', 2, { env })
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(home), 'B')
})

test('a rollback or a failed deploy publishes the port of the current shared/.env', async () => {
  const { home, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1, { onPort: true }).code, 0)
  const port = await freePort()
  writeFileSync(
    join(home, 'shared', '.env'),
    `PORT=${port}\nDATABASE_URL=mysql://u:p@127.0.0.1:1/db\n`
  )
  const proxy = () => readFileSync(join(web, '.htaccess'), 'utf8')
  assert.notEqual(deploy(home, 'B', 2, { onPort: true, api: 'process.exit(1)' }).code, 0)
  assert.ok(proxy().includes(`http://127.0.0.1:${port}/api$1`))
  assert.equal(await portTag(port), 'A')
  assert.equal(deploy(home, 'C', 3, { onPort: true }).code, 0)
  const next = await freePort()
  writeFileSync(
    join(home, 'shared', '.env'),
    `PORT=${next}\nDATABASE_URL=mysql://u:p@127.0.0.1:1/db\n`
  )
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.ok(proxy().includes(`http://127.0.0.1:${next}/api$1`))
  assert.equal(await portTag(next), 'A')
})

test('a deploy cut off after the switch can still be rolled back', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = readlinkSync(join(home, 'current'))
  const slow = `
    import http from 'node:http'
    setTimeout(() => {
      http
        .createServer((req, res) => res.end('{"status":"ok","tag":"slow"}'))
        .listen(where, listening)
    }, 2000)
    process.on('SIGTERM', () => process.exit(0))`
  const child = spawn('bash', [join(home, 'bin', 'remote.sh'), 'deploy', commit(2)], {
    env: { ...process.env, WEATHERHUB_HOME: home, WEATHERHUB_START_TIMEOUT: '10' },
    stdio: ['pipe', 'ignore', 'ignore']
  })
  child.stdin.end(makeRelease('B', { api: slow }))
  await waitFor(() => readlinkSync(join(home, 'current')) !== first)
  child.kill('SIGKILL')
  const result = run(home, 'remote.sh', ['rollback'])
  assert.equal(result.code, 0, result.err)
  assert.equal(readlinkSync(join(home, 'current')), first)
  assert.equal(await healthTag(home), 'A')
})

test('a stalled upload is given up and leaves nothing behind', async () => {
  const { home } = await makeHome()
  const child = spawn('bash', [join(home, 'bin', 'remote.sh'), 'deploy', commit(1)], {
    env: { ...process.env, WEATHERHUB_HOME: home, WEATHERHUB_UPLOAD_TIMEOUT: '1' },
    stdio: ['pipe', 'ignore', 'pipe']
  })
  let err = ''
  child.stderr.on('data', (chunk) => (err += chunk))
  child.stdin.write(makeRelease('A').subarray(0, 100))
  const code = await new Promise((resolve) => child.on('exit', resolve))
  child.stdin.destroy()
  assert.notEqual(code, 0)
  assert.match(err, /could not read the upload/)
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
})

test('a PID file naming another process never gets that process stopped', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const foreign = spawn('sleep', ['30'])
  strangers.push(foreign)
  writeFileSync(join(home, 'run', 'api.pid'), `${foreign.pid}\n`)
  assert.equal(run(home, 'ensure-api.sh', ['stop']).code, 0)
  assert.deepEqual(apiProcesses(home), [])
  writeFileSync(join(home, 'run', 'api.pid'), `${foreign.pid}\n`)
  assert.equal(run(home, 'ensure-api.sh', ['restart']).code, 0)
  writeFileSync(join(home, 'run', 'api.pid'), `${foreign.pid}\n`)
  assert.equal(run(home, 'ensure-api.sh', ['check']).code, 0)
  assert.equal(foreign.exitCode, null)
  assert.equal(foreign.signalCode, null)
  assert.equal(await healthTag(home), 'A')
  assert.equal(apiProcesses(home).length, 1)
})

/**
 * A git repository (older and newer change the app, docs changes only the
 * README) and a fake ssh that runs remote.sh as the forced command does.
 */
async function makePushSetup() {
  const server = await makeHome()
  const repo = mkdtempSync(join(tmpdir(), 'weatherhub-repo-'))
  temps.push(repo)
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()
  const change = (file, message) => {
    mkdirSync(join(repo, file, '..'), { recursive: true })
    appendFileSync(join(repo, file), `${message}\n`)
    git('add', '-A')
    git('commit', '-q', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q')
  const older = change('apps/web/a.txt', 'one')
  const newer = change('apps/web/a.txt', 'two')
  const docs = change('README.md', 'three')
  const forced = join(repo, '.bin')
  const open = join(repo, '.bin-open')
  for (const dir of [forced, open]) mkdirSync(dir)
  // The last argument is the command line, as the forced command sees it.
  writeFileSync(
    join(forced, 'ssh'),
    '#!/usr/bin/env bash\nSSH_ORIGINAL_COMMAND="${@: -1}" exec bash "$WEATHERHUB_HOME/bin/remote.sh"\n',
    { mode: 0o755 }
  )
  // A key without the forced command runs whatever it is sent.
  writeFileSync(join(open, 'ssh'), '#!/usr/bin/env bash\nexec bash -c "${@: -1}"\n', {
    mode: 0o755
  })
  const tarball = join(repo, 'release.tgz')
  const push = (commitHash, tag, { smoke = 'true', env = {}, ssh = forced } = {}) => {
    writeFileSync(tarball, makeRelease(tag))
    const result = spawnSync('bash', [join(here, 'push.sh'), tarball, commitHash], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${ssh}:${process.env.PATH}`,
        WEATHERHUB_HOME: server.home,
        WEATHERHUB_START_TIMEOUT: '10',
        SSH_HOST: 'host',
        SSH_PORT: '22',
        SSH_USER: 'user',
        DEPLOY_BASE_URL: 'https://example.invalid',
        DEPLOY_SMOKE: smoke,
        // Tests run in GitHub Actions too, where warnings go to stdout.
        GITHUB_ACTIONS: '',
        ...env
      }
    })
    return { code: result.status, out: result.stdout, err: result.stderr }
  }
  return { ...server, older, newer, docs, push, open }
}

test('push deploys through the forced command and warns about a missing cron line', async () => {
  const { home, newer, push } = await makePushSetup()
  const result = push(newer, 'N', { env: { DEPLOY_EXPECT_FORCED_COMMAND: '1' } })
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^deployed /m)
  assert.match(result.err, /cron line is missing/)
  assert.equal(await healthTag(home), 'N')
  const inActions = push(newer, 'N2', { env: { GITHUB_ACTIONS: 'true', DEPLOY_FORCE: '1' } })
  assert.equal(inActions.code, 0, inActions.err)
  assert.match(inActions.out, /^::warning::the ensure-api.sh cron line is missing/m)
})

test('push refuses a deploy key that can run any command', async () => {
  const { home, newer, push, open } = await makePushSetup()
  const result = push(newer, 'N', { ssh: open, env: { DEPLOY_EXPECT_FORCED_COMMAND: '1' } })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /can run any command/)
  assert.equal(await healthTag(home).catch(() => 'down'), 'down')
})

test('push deploys again after a red deploy, even with nothing deployable changed', async () => {
  const { home, newer, docs, push } = await makePushSetup()
  // A first release that fails smoke.sh has no release to roll back to.
  const red = push(newer, 'N', { smoke: 'false' })
  assert.notEqual(red.code, 0)
  assert.match(red.err, /the rollback failed too/)
  const again = push(docs, 'D')
  assert.equal(again.code, 0, again.err)
  assert.match(again.out, /^deployed /m)
  assert.equal(await healthTag(home), 'D')
  const skipped = push(docs, 'D2')
  assert.match(skipped.out, /nothing deployable changed/)
})

test('push refuses a commit that is not in the repository', async () => {
  const { push } = await makePushSetup()
  const result = push('0123456789abcdef0123456789abcdef01234567', 'X')
  assert.notEqual(result.code, 0)
  assert.match(result.err, /is not a commit in this repository/)
})

test('push rolls back when the smoke test fails', async () => {
  const { home, older, newer, push } = await makePushSetup()
  assert.equal(push(older, 'O').code, 0)
  const result = push(newer, 'N', { smoke: 'false' })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /smoke test failed, rolling back/)
  assert.match(result.out, /rolled back to /)
  assert.equal(await healthTag(home), 'O')
})

test('push does not put an older commit over a newer one, even with old scripts', async () => {
  const { home, older, newer, push } = await makePushSetup()
  assert.equal(push(newer, 'N').code, 0)
  const script = join(home, 'bin', 'ensure-api.sh')
  const installed = readFileSync(script)
  appendFileSync(script, '# a newer version\n')
  const result = push(older, 'O')
  writeFileSync(script, installed)
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /already contains/)
  assert.equal(await healthTag(home), 'N')
})

test('push skips a commit that changes nothing deployable, unless forced', async () => {
  const { home, newer, docs, push } = await makePushSetup()
  assert.equal(push(newer, 'N').code, 0)
  for (const commitHash of [docs, newer]) {
    const result = push(commitHash, 'D')
    assert.equal(result.code, 0, result.err)
    assert.match(result.out, /nothing deployable changed/)
  }
  assert.equal(await healthTag(home), 'N')
  const forced = push(docs, 'D', { env: { DEPLOY_FORCE: '1' } })
  assert.match(forced.out, /^deployed /m)
  assert.equal(await healthTag(home), 'D')
})

test('push refuses to deploy when the server scripts differ from the repo', async () => {
  const { home, newer, push } = await makePushSetup()
  appendFileSync(join(home, 'bin', 'ensure-api.sh'), '# local change\n')
  const result = push(newer, 'N')
  assert.notEqual(result.code, 0)
  assert.match(result.err, /server scripts differ/)
  assert.equal(await healthTag(home).catch(() => 'down'), 'down')
})

const HEAP_FLAGS = '--max-old-space-size=128,--max-semi-space-size=2'

test('a deploy runs the migrations once, with shared/.env, before the new API starts', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  takeEvents(home)
  const result = deploy(home, 'B', 2)
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^migrate: done$/m)
  assert.deepEqual(takeEvents(home), [`migrate B env ${HEAP_FLAGS}`, 'start B'])
  assert.equal(await healthTag(home), 'B')
  // Neither a rollback nor a restart migrates.
  assert.equal(run(home, 'remote.sh', ['rollback']).code, 0)
  assert.equal(run(home, 'remote.sh', ['restart']).code, 0)
  assert.deepEqual(takeEvents(home), ['start A', 'start A'])
})

test('failed migrations keep the current release and its API running', async () => {
  const { home, web } = await makeHome()
  const id = deployChecked(home, 'A', 1)
  const before = {
    releases: releases(home),
    pid: pid(home),
    current: readlinkSync(join(home, 'current'))
  }
  takeEvents(home)
  writeFileSync(join(home, 'run', 'fail-migrate'), '')
  const result = deploy(home, 'B', 2)
  assert.notEqual(result.code, 0)
  assert.match(result.out, /^migrate: failed \(ER_TEST\)$/m)
  assert.match(result.err, new RegExp(`^remote: migrations failed; kept ${id}$`, 'm'))
  assert.deepEqual(takeEvents(home), [`migrate B env ${HEAP_FLAGS}`])
  assert.deepEqual(
    { releases: releases(home), pid: pid(home), current: readlinkSync(join(home, 'current')) },
    before
  )
  assert.deepEqual(
    readdirSync(join(home, 'releases')).filter((name) => name.startsWith('.')),
    []
  )
  assert.equal(await healthTag(home), 'A')
  assert.match(page(web), /WeatherHub A/)
  assert.match(statusOf(home), /^checked: yes$/m)
})

test('migrations that hang are stopped and keep the current release', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  const result = deploy(home, 'B', 2, {
    files: { 'api/dist/migrate.js': 'setInterval(() => {}, 1000)\n' },
    env: { WEATHERHUB_MIGRATE_TIMEOUT: '1' }
  })
  assert.notEqual(result.code, 0)
  assert.match(result.out, /^migrate: failed \(timeout\)$/m)
  assert.match(result.err, /migrations failed/)
  assert.equal(await healthTag(home), 'A')
})

/** A fake dist/geonames-import.js: records its run, prints `line`, exits with `code`. */
const importer = (line, code = 0) => `import { appendFileSync } from 'node:fs'
  const flags = process.execArgv.filter((arg) => arg.startsWith('--max')).join(',')
  appendFileSync(new URL('../../../../run/events', import.meta.url),
    'geonames ' + process.argv.slice(2).join(' ') + ' ' + (process.env.DATABASE_URL ? 'env ' : '') + flags + '\\n')
  console.log(${JSON.stringify(line)})
  process.exit(${code})\n`

test('a deploy fills the place table after the migrations, before the new API starts', async () => {
  const { home } = await makeHome()
  const result = deploy(home, 'A', 1, {
    files: { 'api/dist/geonames-import.js': importer('geonames: imported 3 places') }
  })
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^geonames: imported 3 places$/m)
  assert.deepEqual(takeEvents(home), [
    `migrate A env ${HEAP_FLAGS}`,
    `geonames --if-empty env ${HEAP_FLAGS}`,
    'start A'
  ])
  assert.equal(await healthTag(home), 'A')
})

test('a failed or hanging place import does not stop the deploy', async () => {
  const { home } = await makeHome()
  const failed = deploy(home, 'A', 1, {
    files: { 'api/dist/geonames-import.js': importer('geonames: failed (http_503)', 1) }
  })
  assert.equal(failed.code, 0, failed.err)
  assert.match(failed.out, /^geonames: failed \(http_503\)$/m)
  assert.match(failed.out, /^remote: place import failed; deploying without it$/m)
  assert.equal(await healthTag(home), 'A')

  const hung = deploy(home, 'B', 2, {
    files: { 'api/dist/geonames-import.js': 'setInterval(() => {}, 1000)\n' },
    env: { WEATHERHUB_GEONAMES_TIMEOUT: '1' }
  })
  assert.equal(hung.code, 0, hung.err)
  assert.match(hung.out, /^geonames: failed \(timeout\)$/m)
  assert.equal(await healthTag(home), 'B')
})

/** A fake dist/climate-fill.js: records its run, prints `line`, exits with `code`. */
const filler = (line, code = 0) => `import { appendFileSync } from 'node:fs'
  const flags = process.execArgv.filter((arg) => arg.startsWith('--max')).join(',')
  appendFileSync(new URL('../../../../run/events', import.meta.url),
    'climate-fill ' + (process.env.DATABASE_URL ? 'env ' : '') + flags + '\\n')
  console.log(${JSON.stringify(line)})
  console.error('a stack with /home/someone')
  process.exit(${code})\n`

test('climate-fill runs the current release and logs its line', async () => {
  const { home } = await makeHome()
  deployChecked(home, 'A', 1)
  takeEvents(home)
  // A release without the command: nothing to do.
  assert.equal(run(home, 'ensure-api.sh', ['climate-fill']).code, 0)
  assert.deepEqual(takeEvents(home), [])

  const ok = filler('climate-fill: prepared 5 cells, 120 left')
  assert.equal(deploy(home, 'B', 2, { files: { 'api/dist/climate-fill.js': ok } }).code, 0)
  takeEvents(home)
  const result = run(home, 'ensure-api.sh', ['climate-fill'])
  assert.equal(result.code, 0, result.err)
  assert.equal(result.out, 'climate-fill: prepared 5 cells, 120 left\n')
  assert.deepEqual(takeEvents(home), [`climate-fill env ${HEAP_FLAGS}`])
  const log = readFileSync(join(home, 'logs', 'api.log'), 'utf8')
  assert.match(log, /\[ensure-api\] climate-fill: prepared 5 cells, 120 left$/m)
  // node's stderr goes to the log, never to the output.
  assert.match(log, /a stack with/)
})

test('a failed or hanging climate-fill fails with its line', async () => {
  const { home } = await makeHome()
  const bad = filler('climate-fill: failed (ECONNREFUSED)', 1)
  assert.equal(deploy(home, 'A', 1, { files: { 'api/dist/climate-fill.js': bad } }).code, 0)
  const failed = run(home, 'ensure-api.sh', ['climate-fill'])
  assert.equal(failed.code, 1)
  assert.equal(failed.out, 'climate-fill: failed (ECONNREFUSED)\n')

  const hang = 'setInterval(() => {}, 1000)\n'
  assert.equal(deploy(home, 'B', 2, { files: { 'api/dist/climate-fill.js': hang } }).code, 0)
  const hung = run(home, 'ensure-api.sh', ['climate-fill'], {
    env: { WEATHERHUB_CLIMATE_FILL_TIMEOUT: '1' }
  })
  assert.equal(hung.code, 1)
  assert.equal(hung.out, 'climate-fill: failed (timeout)\n')
})

test('a crashing migration keeps its stack out of the deploy output', async () => {
  const { home } = await makeHome()
  const result = deploy(home, 'A', 1, {
    files: { 'api/dist/migrate.js': "throw new Error('stack with /home/someone')\n" }
  })
  assert.notEqual(result.code, 0)
  assert.equal(result.err.trim(), 'remote: migrations failed')
  assert.doesNotMatch(result.out + result.err, /someone/)
  assert.match(readFileSync(join(home, 'logs', 'api.log'), 'utf8'), /stack with \/home\/someone/)
})
