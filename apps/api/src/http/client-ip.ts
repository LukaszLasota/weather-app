import { isIP } from 'node:net'
import { normalizeIp } from '@nestjs/throttler'

/** Addresses Apache's proxy connects from on the shared host. */
const LOOPBACK = new Set(['127.0.0.1', '::1'])

/**
 * The client address used for rate limits. Behind Apache the connection comes
 * from the loopback, and X-Forwarded-For lists the original client first,
 * followed by any proxies on the way. Other accounts on the same server can reach the
 * loopback too and forge the header: use the result only for limits, never
 * for permissions. A forged value must still be a valid IP, so the limiter's
 * map cannot grow by long keys.
 *
 * IPv4-mapped IPv6 becomes plain IPv4, and other IPv6 addresses become their
 * /64 prefix: a client usually holds a whole /64 and could switch addresses.
 */
export function clientIp(
  remoteAddress: string | undefined,
  forwardedFor: string | string[] | undefined
): string {
  const remote = remoteAddress ? normalizeIp(remoteAddress) : 'unknown'
  if (!LOOPBACK.has(remote) || forwardedFor === undefined) return remote
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor
  const client = header
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .at(0)
  return client !== undefined && isIP(client) !== 0 ? normalizeIp(client) : remote
}
