// The scripts written into the pages of the static front, as the hashes a
// Content-Security-Policy names them by. They change with every build (the
// import map holds the name of the entry file), so pack.sh fills them in:
//   node scripts/deploy/inline-scripts.mjs <directory with .htaccess and pages>
import { createHash } from 'node:crypto'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const PLACE = '__INLINE_SCRIPTS__'

/** The pages of `dir`; Storybook has a policy of its own. */
const pagesOf = (dir) =>
  globSync('**/*.html', { cwd: dir, exclude: ['storybook/**'] }).map((page) => join(dir, page))

/** `'sha256-…'` for each different script that a browser would run or read as an import map. */
export function inlineScripts(dir) {
  const hashes = new Set()
  for (const page of pagesOf(dir)) {
    for (const [, attributes, text] of readFileSync(page, 'utf8').matchAll(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
    )) {
      if (/\ssrc=/i.test(attributes) || /\stype="application\/json"/i.test(attributes)) continue
      hashes.add(`'sha256-${createHash('sha256').update(text).digest('base64')}'`)
    }
  }
  if (hashes.size === 0) throw new Error(`No inline scripts in the pages of ${dir}`)
  return [...hashes].sort()
}

/** The rules of an .htaccess for the pages of `dir`. */
export function withInlineScripts(htaccess, dir) {
  if (htaccess.split(PLACE).length !== 2) throw new Error(`Expected ${PLACE} once`)
  return htaccess.replace(PLACE, inlineScripts(dir).join(' '))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2]
  if (!dir) throw new Error('usage: inline-scripts.mjs <directory>')
  const file = join(dir, '.htaccess')
  writeFileSync(file, withInlineScripts(readFileSync(file, 'utf8'), dir))
}
