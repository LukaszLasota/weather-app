import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** See data/README.md. */
const LIST = new URL('../../data/common-passwords.txt', import.meta.url)
/** Characters of a line there: the start of a hash. */
const LINE = 8
/** What our own site makes people think of. */
const SITE_WORDS = ['weatherhub', 'weather', 'pogoda']
/** A shorter word is part of too many others. */
const MIN_WORD = 4
/** Different characters. */
const MIN_DIFFERENT = 4
/** Characters besides such words. */
const MIN_REST = 8

let list: ReadonlySet<string> | undefined
const common = () => (list ??= new Set(readFileSync(LIST, 'utf8').split('\n').filter(Boolean)))

const plain = (text: string) => text.normalize('NFKC').toLowerCase()

/** How the list names a password; scripts/data/common-passwords.mjs does the same. */
const nameOf = (password: string) =>
  createHash('sha256').update(password).digest('base64url').slice(0, LINE)

/**
 * Whether a new password is among the first a stranger would try: one of the
 * most common ones, a few characters over and over, or little more than the
 * name of the site or something `about` the person: a name or an address, a
 * side of the address, or a word of these. Any other is fine, whatever
 * characters it has.
 */
export function isWeakPassword(password: string, about: readonly string[] = []): boolean {
  const text = plain(password)
  if (common().has(nameOf(text)) || new Set(text).size < MIN_DIFFERENT) return true
  const own = about.map(plain)
  const parts = own.flatMap((whole) => [whole, ...whole.split('@'), ...whole.split(/\P{L}+/u)])
  const words = [...SITE_WORDS, ...parts]
    .filter((word) => word.length >= MIN_WORD)
    .sort((a, b) => b.length - a.length)
  const rest = words.reduce((left, word) => left.replaceAll(word, ''), text)
  return rest !== text && rest.length < MIN_REST
}
