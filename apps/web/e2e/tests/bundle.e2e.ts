import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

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
