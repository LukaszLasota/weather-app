// Compute a pull request diff with git, for diffs the GitHub API refuses to
// return (over 20,000 lines or 300 files). Only reads git objects: nothing
// from the pull request is executed (no external diff or textconv drivers).

import { execFileSync } from 'node:child_process'

const OID = /^[0-9a-f]{40}$/
const GIT_TIMEOUT_MS = 120_000

/**
 * Environment that makes git send the token as an HTTP header to GitHub,
 * without putting it on the command line. Empty without a token, so local
 * runs keep using the developer's own git credentials.
 */
export function gitAuthEnv(token, host = 'https://github.com/', baseEnv = process.env) {
  if (!token) return {}
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  // Append after any GIT_CONFIG_* entries already in the environment.
  const index = Number.parseInt(baseEnv.GIT_CONFIG_COUNT ?? '0', 10) || 0
  return {
    GIT_CONFIG_COUNT: String(index + 1),
    [`GIT_CONFIG_KEY_${index}`]: `http.${host}.extraheader`,
    [`GIT_CONFIG_VALUE_${index}`]: `AUTHORIZATION: basic ${basic}`
  }
}

/** Short reason for a failed git call, safe to show in a PR comment. */
export function gitErrorReason(error) {
  const stderr = String(error.stderr ?? '').trim()
  if (stderr) return stderr.split('\n').pop()
  if (error.code) return String(error.code)
  if (error.signal) return `killed by ${error.signal}`
  return `exit ${error.status}`
}

function runGit(args, { cwd, env, input }) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      input,
      maxBuffer: 64 * 1024 * 1024,
      // A stalled fetch must not hold the job until GitHub kills it.
      timeout: GIT_TIMEOUT_MS,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
      stdio: ['pipe', 'pipe', 'pipe']
    })
  } catch (error) {
    throw new Error(`git ${args[0]} failed: ${gitErrorReason(error)}`, { cause: error })
  }
}

function hasCommit(oid, options) {
  try {
    runGit(['cat-file', '-e', `${oid}^{commit}`], options)
    return true
  } catch {
    return false
  }
}

/**
 * Make the pull request head (and the base) available locally: fetches
 * `refs/pull/<n>/head`, and the base commit when it is missing.
 */
export function fetchPullHead({
  baseOid,
  headOid,
  prNumber,
  remote = 'origin',
  cwd = process.cwd(),
  env = {}
}) {
  if (!OID.test(baseOid) || !OID.test(headOid)) throw new Error('invalid commit id')
  if (!/^\d+$/.test(String(prNumber))) throw new Error('invalid pull request number')
  const options = { cwd, env }
  if (hasCommit(baseOid, options) && hasCommit(headOid, options)) return
  const refspecs = [`+refs/pull/${prNumber}/head:refs/remotes/ai-review/pr-${prNumber}`]
  // In CI the full-history checkout already has the base; this mainly helps
  // local runs on an outdated clone (GitHub serves reachable commits by id).
  if (!hasCommit(baseOid, options)) refspecs.unshift(baseOid)
  runGit(['fetch', '--quiet', '--no-tags', remote, ...refspecs], options)
  if (!hasCommit(headOid, options))
    throw new Error(
      'the pull request head moved while the review ran; the next run covers the new head'
    )
}

/**
 * Fetch every file of a commit in one request. The CI checkout is a partial
 * clone without file contents, where git would otherwise fetch each file on
 * first read, one round trip at a time. A full clone has nothing to fetch.
 */
export function prefetchTree({ oid, remote = 'origin', cwd = process.cwd(), env = {} }) {
  if (!OID.test(oid)) throw new Error('invalid commit id')
  const options = { cwd, env }
  // Missing objects print as "?<id>" without triggering a lazy fetch; in a
  // full clone (local runs) nothing is missing and no request is made.
  const missing = runGit(['rev-list', '--objects', '--no-walk', '--missing=print', oid], options)
    .split('\n')
    .filter((line) => line.startsWith('?'))
    .map((line) => line.slice(1).trim())
  if (!missing.length) return 0
  runGit(
    [
      '-c',
      'fetch.negotiationAlgorithm=noop',
      'fetch',
      '--quiet',
      '--no-tags',
      '--no-write-fetch-head',
      '--filter=blob:none',
      remote,
      '--stdin'
    ],
    { ...options, input: missing.join('\n') + '\n' }
  )
  return missing.length
}

/** Three-dot diff between the base and the pull request head. */
export function localDiff({
  baseOid,
  headOid,
  prNumber,
  remote = 'origin',
  cwd = process.cwd(),
  env = {}
}) {
  fetchPullHead({ baseOid, headOid, prNumber, remote, cwd, env })
  return runGit(
    ['diff', '--no-color', '--no-ext-diff', '--no-textconv', `${baseOid}...${headOid}`],
    { cwd, env }
  )
}
