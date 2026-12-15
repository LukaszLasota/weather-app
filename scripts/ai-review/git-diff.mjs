// Compute a pull request diff with git, for diffs the GitHub API refuses to
// return (over 20,000 lines or 300 files). Only reads git objects: nothing
// from the pull request is executed (no external diff or textconv drivers).

import { execFileSync } from 'node:child_process'

const OID = /^[0-9a-f]{40}$/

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

/**
 * Three-dot diff between the base and the pull request head.
 * Fetches `refs/pull/<n>/head` (and the base commit when it is missing).
 */
export function localDiff({
  baseOid,
  headOid,
  prNumber,
  remote = 'origin',
  cwd = process.cwd(),
  env = {}
}) {
  if (!OID.test(baseOid) || !OID.test(headOid)) throw new Error('invalid commit id')
  if (!/^\d+$/.test(String(prNumber))) throw new Error('invalid pull request number')

  const run = (args) => {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      throw new Error(`git ${args[0]} failed: ${gitErrorReason(error)}`, { cause: error })
    }
  }
  const hasCommit = (oid) => {
    try {
      run(['cat-file', '-e', `${oid}^{commit}`])
      return true
    } catch {
      return false
    }
  }

  const refspecs = [`+refs/pull/${prNumber}/head:refs/remotes/ai-review/pr-${prNumber}`]
  // In CI the full-history checkout already has the base; this mainly helps
  // local runs on an outdated clone (GitHub serves reachable commits by id).
  if (!hasCommit(baseOid)) refspecs.unshift(baseOid)
  run(['fetch', '--quiet', '--no-tags', remote, ...refspecs])
  if (!hasCommit(headOid))
    throw new Error(
      'the pull request head moved while the review ran; the next run covers the new head'
    )
  return run(['diff', '--no-color', '--no-ext-diff', '--no-textconv', `${baseOid}...${headOid}`])
}
