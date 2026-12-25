import { COOKIE_PREFIX } from './auth.js'

/** Spaces and tabs are all that may stand before a name in a `Cookie` header. */
const OURS = new RegExp(`^[ \\t]*${COOKIE_PREFIX}\\.[\\w.-]+=`)

/**
 * The cookies of a `Cookie` header that are ours by their exact name, or
 * undefined when there are none.
 *
 * Browsers keep other hosts from setting a `__Host-` cookie, but they compare
 * the raw name. Better Auth trims it first, and trims more than spaces: with
 * a no-break space in front, a site on our shared parent domain could set a
 * cookie that Better Auth takes for ours, and so sign a visitor in to an
 * account of its own.
 */
export function ownCookies(header: string): string | undefined {
  const own = header.split(';').filter((cookie) => OURS.test(cookie))
  return own.length > 0 ? own.join(';') : undefined
}
