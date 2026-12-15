import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitAuthEnv, localDiff } from './git-diff.mjs';

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

function commitFile(cwd, name, content) {
  writeFileSync(join(cwd, name), content);
  git(cwd, 'add', name);
  git(cwd, 'commit', '-q', '-m', `add ${name}`);
  return git(cwd, 'rev-parse', 'HEAD');
}

// origin: main has a.txt, then c.txt; the pull request branches off after a.txt
// and adds b.txt. Its head is published only as refs/pull/7/head, like on GitHub.
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ai-review-git-'));
  const origin = join(root, 'origin');
  git(root, 'init', '-q', '-b', 'main', origin);
  commitFile(origin, 'a.txt', 'one\n');
  git(origin, 'checkout', '-q', '-b', 'feature');
  const headOid = commitFile(origin, 'b.txt', 'new\n');
  git(origin, 'update-ref', 'refs/pull/7/head', headOid);
  git(origin, 'checkout', '-q', 'main');
  git(origin, 'branch', '-q', '-D', 'feature');
  const baseOid = commitFile(origin, 'c.txt', 'main moved on\n');
  const clone = join(root, 'clone');
  git(root, 'clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin, clone);
  return { root, clone, baseOid, headOid };
}

test('localDiff fetches the pull request head and returns the three-dot diff', () => {
  const { root, clone, baseOid, headOid } = setup();
  try {
    const diff = localDiff({ baseOid, headOid, prNumber: 7, cwd: clone });
    assert.match(diff, /diff --git a\/b\.txt b\/b\.txt/);
    assert.doesNotMatch(diff, /c\.txt/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('localDiff reports a head that moved after the metadata was read', () => {
  const { root, clone, baseOid } = setup();
  try {
    assert.throws(() => localDiff({ baseOid, headOid: 'f'.repeat(40), prNumber: 7, cwd: clone }), /head moved/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('localDiff rejects invalid commit ids and pull request numbers before running git', () => {
  assert.throws(() => localDiff({ baseOid: 'main', headOid: 'a'.repeat(40), prNumber: 7 }), /invalid commit id/);
  assert.throws(() => localDiff({ baseOid: 'a'.repeat(40), headOid: 'b'.repeat(40), prNumber: '7; rm -rf /' }), /invalid pull request number/);
});

test('localDiff surfaces a failed fetch with git’s own message', () => {
  const { root, clone, baseOid, headOid } = setup();
  try {
    assert.throws(() => localDiff({ baseOid, headOid, prNumber: 8, cwd: clone }), /git fetch failed: .*refs\/pull\/8\/head/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('gitAuthEnv passes the token as an extra header through env, not argv', () => {
  assert.deepEqual(gitAuthEnv(''), {});
  const env = gitAuthEnv('abc');
  assert.equal(env.GIT_CONFIG_COUNT, '1');
  assert.equal(env.GIT_CONFIG_KEY_0, 'http.https://github.com/.extraheader');
  assert.equal(env.GIT_CONFIG_VALUE_0, `AUTHORIZATION: basic ${Buffer.from('x-access-token:abc').toString('base64')}`);
});
