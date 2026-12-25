// Tests for inline-scripts.mjs on small sites of their own.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { inlineScripts, withInlineScripts } from './inline-scripts.mjs'

const dirs = []
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

/** A directory with these files. */
function site(files) {
  const dir = mkdtempSync(join(tmpdir(), 'weatherhub-pages-'))
  dirs.push(dir)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`
const map = '{"imports":{"#entry":"/_nuxt/App.js"}}'
const code = '\n let a = 1 < 2\n'
const page = `<script type="importmap">${map}</script><script>${code}</script>
<script type="module" src="/_nuxt/App.js" crossorigin></script>
<script type="application/json" id="__NUXT_DATA__">[1]</script>`

test('names every script written into a page once, also deep down', () => {
  const dir = site({
    'index.html': '<script>go()</script>',
    '200.html': page,
    'pl/map/index.html': page,
    'storybook/index.html': '<script>storybook()</script>',
    'note.txt': '<script>no page</script>'
  })
  assert.deepEqual(inlineScripts(dir), [map, code, 'go()'].map(hash).sort())
})

test('fills them into the .htaccess next to the pages', () => {
  const rules = `X "script-src 'self' __INLINE_SCRIPTS__;"\n`
  const dir = site({ 'index.html': page, '.htaccess': rules })
  const run = spawnSync('node', [join(import.meta.dirname, 'inline-scripts.mjs'), dir])
  assert.equal(run.status, 0, String(run.stderr))
  assert.equal(
    readFileSync(join(dir, '.htaccess'), 'utf8'),
    `X "script-src 'self' ${inlineScripts(dir).join(' ')};"\n`
  )
})

test('stops a release whose pages or rules are not what it expects', () => {
  assert.throws(() => inlineScripts(site({ 'index.html': '<p>none</p>' })), /No inline scripts/)
  assert.throws(() => withInlineScripts('no place', site({ 'index.html': page })), /Expected/)
})
