import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fetchPullHead, gitAuthEnv, gitErrorReason, localDiff, prefetchTree } from './git-diff.mjs'

const git = (cwd, ...args) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      ...args
    ],
    {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }
  ).trim()

function commitFile(cwd, name, content) {
  writeFileSync(join(cwd, name), content)
  git(cwd, 'add', name)
  git(cwd, 'commit', '-q', '-m', `add ${name}`)
  return git(cwd, 'rev-parse', 'HEAD')
}

// origin: main has a.txt, then c.txt; the pull request branches off after a.txt
// and adds b.txt. Its head is published only as refs/pull/7/head, like on GitHub.
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ai-review-git-'))
  const origin = join(root, 'origin')
  git(root, 'init', '-q', '-b', 'main', origin)
  commitFile(origin, 'a.txt', 'one\n')
  git(origin, 'checkout', '-q', '-b', 'feature')
  const headOid = commitFile(origin, 'b.txt', 'new\n')
  git(origin, 'update-ref', 'refs/pull/7/head', headOid)
  git(origin, 'checkout', '-q', 'main')
  git(origin, 'branch', '-q', '-D', 'feature')
  const baseOid = commitFile(origin, 'c.txt', 'main moved on\n')
  const clone = join(root, 'clone')
  git(root, 'clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin, clone)
  return { root, clone, baseOid, headOid }
}

test('localDiff fetches the pull request head and returns the three-dot diff', () => {
  const { root, clone, baseOid, headOid } = setup()
  try {
    const diff = localDiff({ baseOid, headOid, prNumber: 7, cwd: clone })
    assert.match(diff, /diff --git a\/b\.txt b\/b\.txt/)
    assert.doesNotMatch(diff, /c\.txt/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('localDiff reports a head that moved after the metadata was read', () => {
  const { root, clone, baseOid } = setup()
  try {
    assert.throws(
      () => localDiff({ baseOid, headOid: 'f'.repeat(40), prNumber: 7, cwd: clone }),
      /head moved/
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('localDiff rejects invalid commit ids and pull request numbers before running git', () => {
  assert.throws(
    () => localDiff({ baseOid: 'main', headOid: 'a'.repeat(40), prNumber: 7 }),
    /invalid commit id/
  )
  assert.throws(
    () => localDiff({ baseOid: 'a'.repeat(40), headOid: 'b'.repeat(40), prNumber: '7; rm -rf /' }),
    /invalid pull request number/
  )
})

test('localDiff surfaces a failed fetch with git’s own message', () => {
  const { root, clone, baseOid, headOid } = setup()
  try {
    assert.throws(
      () => localDiff({ baseOid, headOid, prNumber: 8, cwd: clone }),
      (error) => {
        assert.match(error.message, /git fetch failed: .*refs\/pull\/8\/head/)
        // The original child-process error stays available for debugging.
        assert.equal(typeof error.cause?.status, 'number')
        return true
      }
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('localDiff fetches a base commit the clone does not have yet', () => {
  const { root, clone, headOid } = setup()
  const origin = join(root, 'origin')
  try {
    // GitHub serves any reachable commit by id; a local origin needs this setting.
    git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
    const newBase = commitFile(origin, 'd.txt', 'after the clone\n')
    const diff = localDiff({ baseOid: newBase, headOid, prNumber: 7, cwd: clone })
    assert.match(diff, /b\.txt/)
    assert.doesNotMatch(diff, /d\.txt/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('gitErrorReason uses the last stderr line, then the error code, then the exit status', () => {
  assert.equal(gitErrorReason({ stderr: 'warning: x\nfatal: bad\n', status: 128 }), 'fatal: bad')
  assert.equal(gitErrorReason({ stderr: '', code: 'ENOBUFS' }), 'ENOBUFS')
  assert.equal(gitErrorReason({ stderr: '', signal: 'SIGTERM', status: null }), 'killed by SIGTERM')
  assert.equal(gitErrorReason({ stderr: '', status: 1 }), 'exit 1')
})

test('gitAuthEnv appends to GIT_CONFIG_* entries that are already set', () => {
  const env = gitAuthEnv('abc', 'https://github.com/', { GIT_CONFIG_COUNT: '2' })
  assert.equal(env.GIT_CONFIG_COUNT, '3')
  assert.equal(env.GIT_CONFIG_KEY_2, 'http.https://github.com/.extraheader')
  assert.equal(env.GIT_CONFIG_KEY_0, undefined)
})

test('gitAuthEnv passes the token as an extra header through env, not argv', () => {
  assert.deepEqual(gitAuthEnv(''), {})
  const env = gitAuthEnv('abc', 'https://github.com/', {})
  assert.equal(env.GIT_CONFIG_COUNT, '1')
  assert.equal(env.GIT_CONFIG_KEY_0, 'http.https://github.com/.extraheader')
  assert.equal(
    env.GIT_CONFIG_VALUE_0,
    `AUTHORIZATION: basic ${Buffer.from('x-access-token:abc').toString('base64')}`
  )
})

test('prefetchTree fetches the missing files of a commit in a partial clone, once', () => {
  const { root, headOid, baseOid } = setup()
  const origin = join(root, 'origin')
  git(origin, 'config', 'uploadpack.allowFilter', 'true')
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
  const partial = join(root, 'partial')
  git(root, 'clone', '-q', '--filter=blob:none', '--no-checkout', `file://${origin}`, partial)
  try {
    fetchPullHead({ baseOid, headOid, prNumber: 7, cwd: partial })
    const missing = () =>
      git(partial, 'rev-list', '--objects', '--no-walk', '--missing=print', headOid)
        .split('\n')
        .filter((line) => line.startsWith('?')).length
    const before = missing()
    assert.ok(before > 0)
    assert.equal(prefetchTree({ oid: headOid, cwd: partial }), before)
    assert.equal(missing(), 0)
    assert.equal(prefetchTree({ oid: headOid, cwd: partial }), 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
