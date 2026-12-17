import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanPath, createRepoTools, TOOL_DEFINITIONS } from './repo-tools.mjs'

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
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  ).trim()

// One commit with source files, a secret file, a binary file and a symlink
// that points outside the repository. The work tree then changes, to prove
// the tools read the commit and not the files on disk.
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ai-review-tools-'))
  git(root, 'init', '-q', '-b', 'main')
  mkdirSync(join(root, 'src/db'), { recursive: true })
  writeFileSync(join(root, 'src/db/store.ts'), 'export function save() {\n  return query()\n}\n')
  writeFileSync(join(root, 'src/app.ts'), "import { save } from './db/store.js'\nsave()\n")
  writeFileSync(join(root, '.env'), 'DB_PASSWORD=save-me\n')
  writeFileSync(join(root, 'logo.png'), Buffer.from([0x89, 0x50, 0x00, 0x01]))
  symlinkSync('/etc/hostname', join(root, 'link'))
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'init')
  const oid = git(root, 'rev-parse', 'HEAD')
  writeFileSync(join(root, 'src/app.ts'), 'changed on disk only\n')
  return { root, oid, tools: createRepoTools({ oid, cwd: root }) }
}

function withRepo(fn) {
  const repo = setup()
  try {
    fn(repo)
  } finally {
    rmSync(repo.root, { recursive: true, force: true })
  }
}

const call = (tools, name, args) => tools.run(name, JSON.stringify(args))

test('TOOL_DEFINITIONS names the three tools', () => {
  assert.deepEqual(
    TOOL_DEFINITIONS.map((tool) => tool.function.name),
    ['read_file', 'search_code', 'list_files']
  )
})

test('cleanPath keeps repository paths and refuses escapes', () => {
  assert.deepEqual(cleanPath('./src/a.ts'), { path: 'src/a.ts' })
  assert.deepEqual(cleanPath('src/'), { path: 'src' })
  assert.deepEqual(cleanPath('', { allowRoot: true }), { path: '' })
  for (const bad of ['', '/etc/passwd', 'src/../.env', 'a//b', 'a/./b', 'a\nb', 42])
    assert.ok(cleanPath(bad).error, `accepted ${JSON.stringify(bad)}`)
})

test('read_file reads the commit with line numbers, not the work tree', () => {
  withRepo(({ tools }) => {
    assert.equal(
      call(tools, 'read_file', { path: 'src/app.ts' }),
      "src/app.ts (lines 1-2 of 2)\n1| import { save } from './db/store.js'\n2| save()"
    )
    assert.equal(
      call(tools, 'read_file', { path: 'src/db/store.ts', start_line: 2, end_line: 2 }),
      'src/db/store.ts (lines 2-2 of 3)\n2|   return query()'
    )
  })
})

test('read_file refuses secrets, folders, binaries, missing files and bad ranges', () => {
  withRepo(({ tools }) => {
    assert.match(call(tools, 'read_file', { path: '.env' }), /^error: .*secrets/)
    assert.match(call(tools, 'read_file', { path: 'src' }), /^error: src is a folder/)
    assert.match(call(tools, 'read_file', { path: 'logo.png' }), /^error: .*binary/)
    assert.match(call(tools, 'read_file', { path: 'nope.ts' }), /^error: .*does not exist/)
    assert.match(call(tools, 'read_file', { path: '../x' }), /^error: /)
    assert.match(
      call(tools, 'read_file', { path: 'src/app.ts', start_line: 9 }),
      /^error: .*only 2 lines/
    )
  })
})

test('read_file returns a symlink as its link text', () => {
  withRepo(({ tools }) => {
    assert.equal(
      call(tools, 'read_file', { path: 'link' }),
      'link (lines 1-1 of 1)\n1| /etc/hostname'
    )
  })
})

test('search_code finds plain text and regexes, by folder, and hides secret files', () => {
  withRepo(({ tools }) => {
    assert.equal(
      call(tools, 'search_code', { pattern: 'save(' }),
      '2 matches\nsrc/app.ts:2: save()\nsrc/db/store.ts:1: export function save() {'
    )
    assert.equal(
      call(tools, 'search_code', {
        pattern: 'SAVE\\(\\)',
        regex: true,
        ignore_case: true,
        path: 'src/db'
      }),
      '1 match\nsrc/db/store.ts:1: export function save() {'
    )
    assert.doesNotMatch(call(tools, 'search_code', { pattern: 'save-me' }), /\.env/)
    assert.equal(call(tools, 'search_code', { pattern: 'nothing-like-this' }), 'no matches')
    assert.match(call(tools, 'search_code', { pattern: '(', regex: true }), /^error: search failed/)
    assert.match(call(tools, 'search_code', { pattern: '' }), /^error: /)
  })
})

test('search_code caps the number of matches it shows', () => {
  withRepo(({ root, oid }) => {
    const tools = createRepoTools({ oid, cwd: root, maxMatches: 1 })
    assert.match(
      call(tools, 'search_code', { pattern: 'save' }),
      /^3 matches\n.*\n\[2 more matches not shown/
    )
  })
})

test('list_files lists a folder or the whole commit', () => {
  withRepo(({ tools }) => {
    assert.equal(call(tools, 'list_files', { path: 'src/db' }), '1 file\nsrc/db/store.ts')
    assert.match(call(tools, 'list_files', { path: '' }), /^5 files\n/)
    assert.match(call(tools, 'list_files', { path: 'missing' }), /^error: nothing at missing/)
  })
})

test('run answers unknown tools and bad arguments with an error text', () => {
  withRepo(({ tools }) => {
    assert.match(tools.run('rm', '{}'), /^error: unknown tool rm/)
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      assert.match(tools.run(name, '{}'), /^error: unknown tool /)
    assert.match(tools.run('read_file', '{"path":'), /not valid JSON/)
    assert.match(tools.run('read_file', '[1]'), /must be a JSON object/)
  })
})

test('read_file caps a long file and says how to read on', () => {
  withRepo(({ root, oid }) => {
    const tools = createRepoTools({ oid, cwd: root, maxChars: 20 })
    assert.match(
      call(tools, 'read_file', { path: 'src/db/store.ts' }),
      /\[cut at 20 characters: ask again with start_line/
    )
  })
})

test('createRepoTools refuses a commit id that is not a full hash', () => {
  assert.throws(() => createRepoTools({ oid: 'HEAD' }), /invalid commit id/)
})
