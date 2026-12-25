// Makes apps/api/data/common-passwords.txt from a list of the most common
// passwords, one a line, the most common first (apps/api/data/README.md says
// which). Usage: node scripts/data/common-passwords.mjs <list.txt>
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const COUNT = 10_000
/** PASSWORD_LENGTH in packages/shared/src/limits.ts: no other could be chosen. */
const LENGTH = { min: 10, max: 128 }

const passwords = new Set()
for (const line of readFileSync(process.argv[2], 'utf8').split(/\r?\n/)) {
  if (line.length < LENGTH.min || line.length > LENGTH.max) continue
  passwords.add(line.normalize('NFKC').toLowerCase())
  if (passwords.size === COUNT) break
}
// As weak-passwords.ts does it. In the order of the alphabet, which says nothing.
const names = [...passwords].map((password) =>
  createHash('sha256').update(password).digest('base64url').slice(0, 8)
)
const out = new URL('../../apps/api/data/common-passwords.txt', import.meta.url)
writeFileSync(out, `${names.sort().join('\n')}\n`)
console.log(`${names.length} passwords`)
