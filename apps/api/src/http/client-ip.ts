import { isIP } from 'node:net'
import { normalizeIp } from '@nestjs/throttler'

/** Addresses a web server on the same machine connects from. */
const LOOPBACK = new Set(['127.0.0.1', '::1'])

/**
 * The client address used for rate limits. Behind the web server the
 * connection comes from the loopback, or from a unix socket and then without
 * an address; the web server appends the real client to X-Forwarded-For, so
 * the last entry counts. Anyone else who can reach the loopback can forge the
 * header: use the result only for limits, never for permissions. A forged
 * value must still be a valid IP, so the limiter's map cannot grow by long
 * keys.
 *
 * IPv4-mapped IPv6 becomes plain IPv4, and other IPv6 addresses become their
 * /64 prefix: a client usually holds a whole /64 and could switch addresses.
 */
export function clientIp(
  remoteAddress: string | undefined,
  forwardedFor: string | string[] | undefined
): string {
  const remote = remoteAddress ? normalizeIp(remoteAddress) : 'unknown'
  const local = !remoteAddress || LOOPBACK.has(remote)
  if (!local || forwardedFor === undefined) return remote
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor
  const last = header
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .at(-1)
  return last !== undefined && isIP(last) !== 0 ? normalizeIp(last) : remote
}
