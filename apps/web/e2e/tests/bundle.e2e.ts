import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { expect, test } from './test'

const SCRIPTS = fileURLToPath(new URL('../../.output/public/_nuxt/', import.meta.url))

// 87 kB for every page, once a page takes a function or an object from a module
// of @weatherhub/shared that has schemas (see its index.ts).
test('no page loads the schema library', () => {
  test.skip(test.info().project.name !== 'desktop', 'the same files for every screen')
  const scripts = readdirSync(SCRIPTS).filter((file) => file.endsWith('.js'))
  expect(scripts.length).toBeGreaterThan(20)
  // The code of an issue in zod: it stays in the minified code.
  const withZod = scripts.filter((file) =>
    readFileSync(SCRIPTS + file, 'utf8').includes('invalid_type')
  )
  expect(withZod).toEqual([])
})

// What every visitor downloads in the background (service-worker/sw.ts): the
// whole site but the map and the charts, which are kept once used.
test('the files kept for a visit without a connection open the site, and no more', () => {
  test.skip(test.info().project.name !== 'desktop', 'the same files for every screen')
  const site = fileURLToPath(new URL('../../.output/public/', import.meta.url))
  const kept = [...readFileSync(`${site}sw.js`, 'utf8').matchAll(/url:[`"']([^`"']+)[`"']/g)].map(
    (match) => match[1]!
  )
  expect(kept).toEqual(expect.arrayContaining(['200.html', 'index.html']))
  const scripts = (text: string) =>
    [...text.matchAll(/_nuxt\/[\w.-]+\.(?:js|css)/g)].map(([url]) => url)
  // The app shell with all it names.
  expect(kept).toEqual(expect.arrayContaining(scripts(readFileSync(`${site}200.html`, 'utf8'))))
  expect(kept.filter((url) => url.startsWith('_i18n/'))).toHaveLength(2)
  // It says which build is the newest: never from the copy.
  expect(kept.filter((url) => url.endsWith('latest.json'))).toEqual([])

  const files = kept.map((url) => readFileSync(site + url))
  const text = files.map(String).join('\n')
  expect(text).not.toContain('maplibregl')
  expect(text).not.toContain('zrender')
  const bytes = files.reduce((sum, file) => sum + gzipSync(file).length, 0)
  expect(bytes).toBeLessThan(600_000)
})
