// Tests for the server scripts (server/remote.sh, server/ensure-api.sh). They
// run the real scripts against a temporary WEATHERHUB_HOME with real node,
// curl, flock, rsync and tar, and a tiny HTTP server in place of the API.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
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
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dirname
const homes = []
const strangers = []

after(() => {
  for (const home of homes) {
    run(home, 'ensure-api.sh', ['stop'])
    rmSync(home, { recursive: true, force: true })
  }
  for (const child of strangers) child.kill('SIGKILL')
})

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** A server layout as after the one-time setup in README "Deployment". */
async function makeHome() {
  const home = mkdtempSync(join(tmpdir(), 'weatherhub-deploy-'))
  homes.push(home)
  const port = await freePort()
  const web = join(home, 'public_html')
  for (const dir of ['bin', 'shared', 'releases', 'public_html']) mkdirSync(join(home, dir))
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

/**
 * A release tarball. `api` is the body of dist/main.js after `port` is set:
 * by default an HTTP server that reports `tag` from /api/health, or answers
 * 500 while the file run/broken-<its pid> exists.
 */
function makeRelease(tag, { api, files } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'weatherhub-release-'))
  try {
    mkdirSync(join(dir, 'api', 'dist'), { recursive: true })
    mkdirSync(join(dir, 'web'), { recursive: true })
    const server = `
      import http from 'node:http'
      import { existsSync } from 'node:fs'
      const broken = new URL('../../../../run/broken-' + process.pid, import.meta.url)
      http.createServer((req, res) => {
        if (existsSync(broken)) return res.writeHead(500).end()
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ status: 'ok', tag: ${JSON.stringify(tag)} }))
      }).listen(port, '127.0.0.1')
      process.on('SIGTERM', () => process.exit(0))`
    writeFileSync(
      join(dir, 'api', 'dist', 'main.js'),
      `const port = Number(process.env.PORT)\n${api ?? server}\n`
    )
    writeFileSync(join(dir, 'api', 'package.json'), '{"type":"module"}\n')
    writeFileSync(join(dir, 'web', 'index.html'), `<title>WeatherHub ${tag}</title>`)
    writeFileSync(join(dir, 'web', '200.html'), `<title>WeatherHub ${tag}</title>`)
    copyFileSync(join(here, 'htaccess'), join(dir, 'web', '.htaccess'))
    for (const [name, content] of Object.entries(files ?? {})) {
      if (content === null) rmSync(join(dir, name))
      else writeFileSync(join(dir, name), content)
    }
    return spawnSync('tar', ['-czf', '-', '-C', dir, 'api', 'web']).stdout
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
  return run(home, 'remote.sh', ['deploy', commit(n)], { input: makeRelease(tag, options) })
}

async function healthTag(port) {
  const response = await fetch(`http://127.0.0.1:${port}/api/health`)
  return (await response.json()).tag
}

const releases = (home) =>
  readdirSync(join(home, 'releases')).filter((name) => !name.startsWith('.'))
const pid = (home) => Number(readFileSync(join(home, 'run', 'api.pid'), 'utf8'))

test('deploy starts the API, publishes the front with the port and keeps the marker', async () => {
  const { home, port, web } = await makeHome()
  const result = deploy(home, 'A', 1)
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /^deployed \d{8}T\d{6}\.\d{3}Z-[0-9a-f]{40}$/m)
  assert.equal(await healthTag(port), 'A')
  assert.match(readFileSync(join(web, 'index.html'), 'utf8'), /WeatherHub A/)
  const htaccess = readFileSync(join(web, '.htaccess'), 'utf8')
  assert.ok(htaccess.includes(`http://127.0.0.1:${port}/api$1 [P,L]`))
  assert.ok(!htaccess.includes('__API_PORT__'))
  assert.ok(existsSync(join(web, '.weatherhub-deploy')))
  assert.ok(!existsSync(join(web, 'left-over.html')))
  assert.equal(statSync(join(web, 'index.html')).mode & 0o777, 0o644)
  assert.match(readlinkSync(join(home, 'current')), /^releases\//)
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
  const { home, port, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const before = releases(home)
  const result = deploy(home, 'B', 2, { api: 'process.exit(1)' })
  assert.notEqual(result.code, 0)
  assert.match(result.err, /did not start/)
  assert.equal(await healthTag(port), 'A')
  assert.match(readFileSync(join(web, 'index.html'), 'utf8'), /WeatherHub A/)
  assert.deepEqual(releases(home), before)
  assert.ok(!existsSync(join(home, 'previous')))
})

test('the first release failing leaves nothing behind', async () => {
  const { home, web } = await makeHome()
  const result = deploy(home, 'A', 1, { api: 'process.exit(1)' })
  assert.notEqual(result.code, 0)
  assert.ok(!existsSync(join(home, 'current')))
  assert.deepEqual(releases(home), [])
  assert.ok(existsSync(join(web, 'left-over.html')))
})

test('rollback goes back once to the previous release', async () => {
  const { home, port, web } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(deploy(home, 'B', 2).code, 0)
  assert.equal(await healthTag(port), 'B')
  const result = run(home, 'remote.sh', ['rollback'])
  assert.equal(result.code, 0, result.err)
  assert.equal(await healthTag(port), 'A')
  assert.match(readFileSync(join(web, 'index.html'), 'utf8'), /WeatherHub A/)
  assert.equal(releases(home).length, 1)
  const again = run(home, 'remote.sh', ['rollback'])
  assert.notEqual(again.code, 0)
  assert.match(again.err, /no previous release/)
})

test('keeps the three newest releases', async () => {
  const { home, port } = await makeHome()
  for (let n = 1; n <= 5; n++) assert.equal(deploy(home, `R${n}`, n).code, 0)
  const kept = releases(home).sort()
  assert.equal(kept.length, 3)
  assert.deepEqual(
    kept.map((id) => id.split('-')[1]),
    [commit(3), commit(4), commit(5)]
  )
  assert.equal(await healthTag(port), 'R5')
})

test('refuses a WEB_DIR without the marker and changes nothing', async () => {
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
  const big = run(home, 'remote.sh', ['deploy', commit(1)], {
    input: makeRelease('A'),
    env: { WEATHERHUB_MAX_UPLOAD_BYTES: '100' }
  })
  assert.match(big.err, /larger than 100 bytes/)
  const incomplete = deploy(home, 'A', 2, { files: { 'web/200.html': null } })
  assert.match(incomplete.err, /no web\/200.html/)
  const garbage = run(home, 'remote.sh', ['deploy', commit(3)], { input: 'not a tarball' })
  assert.match(garbage.err, /not a valid tarball/)
  for (const result of [name, big, incomplete, garbage]) assert.notEqual(result.code, 0)
  assert.deepEqual(readdirSync(join(home, 'releases')), [])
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
  }
  for (const command of ['', 'sh -c id', 'status; id', 'deploy']) {
    const result = status(command)
    assert.notEqual(result.status, 0, command)
    assert.doesNotMatch(result.stdout, /uid=/)
  }
})

test('version prints the checksums push.sh compares with the repo', async () => {
  const { home } = await makeHome()
  const result = run(home, 'remote.sh', ['version'])
  const local = spawnSync('sha256sum', ['remote.sh', 'ensure-api.sh'], {
    cwd: join(here, 'server'),
    encoding: 'utf8'
  })
  assert.equal(result.out, local.stdout)
})

test('check starts the API again after it died', async () => {
  const { home, port } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const first = pid(home)
  process.kill(first, 'SIGKILL')
  await new Promise((resolve) => setTimeout(resolve, 300))
  const result = run(home, 'ensure-api.sh', ['check'])
  assert.equal(result.code, 0, result.err)
  assert.notEqual(pid(home), first)
  assert.equal(await healthTag(port), 'A')
})

test('check restarts the API after three checks without an answer', async () => {
  const { home, port } = await makeHome()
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
  assert.equal(await healthTag(port), 'A')
  assert.ok(!existsSync(join(home, 'run', 'api.failures')))
  assert.match(readFileSync(join(home, 'logs', 'api.log'), 'utf8'), /did not answer 3 times/)
})

test('check never starts the API while another process answers on the port', async () => {
  const { home, port } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  assert.equal(run(home, 'ensure-api.sh', ['stop']).code, 0)
  const stranger = spawn(process.execPath, [
    '-e',
    `require('node:http').createServer((q, s) => s.end('{"tag":"stranger"}')).listen(${port}, '127.0.0.1')`
  ])
  strangers.push(stranger)
  for (let i = 0; i < 50; i++) {
    if (await healthTag(port).catch(() => null)) break
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const result = run(home, 'ensure-api.sh', ['check'])
  assert.notEqual(result.code, 0)
  assert.match(result.err, /not from our process/)
  assert.ok(!existsSync(join(home, 'run', 'api.pid')))
  assert.equal(await healthTag(port), 'stranger')
  stranger.kill('SIGKILL')
})

test('check rotates the log above the size limit', async () => {
  const { home } = await makeHome()
  assert.equal(deploy(home, 'A', 1).code, 0)
  const log = join(home, 'logs', 'api.log')
  writeFileSync(log, 'x'.repeat(500))
  const result = run(home, 'ensure-api.sh', ['check'], { env: { WEATHERHUB_MAX_LOG_BYTES: '100' } })
  assert.equal(result.code, 0, result.err)
  assert.equal(readFileSync(`${log}.1`, 'utf8').length, 500)
  assert.ok(statSync(log).size < 100)
})
