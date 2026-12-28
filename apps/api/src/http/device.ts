/** The first match counts: most browsers also carry the names of those they descend from. */
const BROWSERS: [name: string, pattern: RegExp][] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\//],
  ['Opera', /\b(?:OPR|OPT|Opera)\//],
  ['Samsung Internet', /\bSamsungBrowser\//],
  ['Firefox', /\b(?:Firefox|FxiOS)\//],
  ['Chrome', /\b(?:Chrome|Chromium|CriOS)\//],
  ['Safari', /\bVersion\/.*\bSafari\//]
]

/** An iPad says it is a Mac unless its owner asks for mobile pages. */
const SYSTEMS: [name: string, pattern: RegExp][] = [
  ['iPhone', /\biPhone\b/],
  ['iPad', /\biPad\b/],
  ['Android', /\bAndroid\b/],
  ['Windows', /\bWindows\b/],
  ['macOS', /\bMacintosh\b/],
  ['ChromeOS', /\bCrOS\b/],
  ['Linux', /\bLinux\b/]
]

const MAX_LENGTH = 512

/**
 * What a person would call their browser, like "Chrome, Windows", or null.
 * Made of the names above only: no version, no model, nothing a client wrote.
 */
export function deviceOf(userAgent: string | undefined): string | null {
  // Runs for every request, and a header can be 16 KB; browsers send far less.
  const text = userAgent?.slice(0, MAX_LENGTH) ?? ''
  const find = (list: typeof BROWSERS) => list.find(([, pattern]) => pattern.test(text))
  const names = [find(BROWSERS), find(SYSTEMS)].flatMap((found) => (found ? [found[0]] : []))
  return names.length > 0 ? names.join(', ') : null
}
