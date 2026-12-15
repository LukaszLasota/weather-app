// Compute a pull request diff with git, for diffs the GitHub API refuses to
// return (over 20,000 lines or 300 files). Only reads git objects: nothing
// from the pull request is executed (no external diff or textconv drivers).

import { execFileSync } from 'node:child_process';

const OID = /^[0-9a-f]{40}$/;

/**
 * Environment that makes git send the token as an HTTP header to GitHub,
 * without putting it on the command line. Empty without a token, so local
 * runs keep using the developer's own git credentials.
 */
export function gitAuthEnv(token, host = 'https://github.com/') {
  if (!token) return {};
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `http.${host}.extraheader`,
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/**
 * Three-dot diff between the base and the pull request head.
 * Fetches `refs/pull/<n>/head` (and the base commit when it is missing).
 */
export function localDiff({ baseOid, headOid, prNumber, remote = 'origin', cwd = process.cwd(), env = {} }) {
  if (!OID.test(baseOid) || !OID.test(headOid)) throw new Error('invalid commit id');
  if (!/^\d+$/.test(String(prNumber))) throw new Error('invalid pull request number');

  const run = (args) => {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      const reason = String(error.stderr || '').trim().split('\n').pop() || `exit ${error.status}`;
      throw new Error(`git ${args[0]} failed: ${reason}`);
    }
  };
  const hasCommit = (oid) => {
    try {
      run(['cat-file', '-e', `${oid}^{commit}`]);
      return true;
    } catch {
      return false;
    }
  };

  const refspecs = [`+refs/pull/${prNumber}/head:refs/remotes/ai-review/pr-${prNumber}`];
  if (!hasCommit(baseOid)) refspecs.unshift(baseOid);
  run(['fetch', '--quiet', '--no-tags', remote, ...refspecs]);
  if (!hasCommit(headOid)) throw new Error('the pull request head moved while the review ran; the next run covers the new head');
  return run(['diff', '--no-color', '--no-ext-diff', '--no-textconv', `${baseOid}...${headOid}`]);
}
