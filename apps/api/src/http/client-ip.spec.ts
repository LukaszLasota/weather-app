import { describe, expect, it } from 'vitest'
import { clientIp } from './client-ip.js'

describe('clientIp', () => {
  it.each([
    ['the last forwarded address behind the loopback', '127.0.0.1', '1.1.1.1, 2.2.2.2', '2.2.2.2'],
    ['the socket address of a direct client', '203.0.113.5', '1.1.1.1', '203.0.113.5'],
    ['the loopback without a header', '::1', undefined, '::1'],
    ['the loopback when the header holds only commas', '127.0.0.1', ' , ', '127.0.0.1'],
    ['the loopback for a long forged value', '127.0.0.1', 'x'.repeat(5000), '127.0.0.1'],
    ['the loopback when the last entry is not an IP', '127.0.0.1', '1.1.1.1, evil', '127.0.0.1'],
    ['the forwarded address behind IPv4-mapped loopback', '::ffff:127.0.0.1', '2.2.2.2', '2.2.2.2'],
    ['plain IPv4 for an IPv4-mapped socket', '::ffff:203.0.113.5', undefined, '203.0.113.5'],
    ['the /64 of an IPv6 client', '2001:db8:1:2:3:4:5:6', undefined, '2001:db8:1:2::/64'],
    ['the /64 of a forwarded IPv6 client', '127.0.0.1', '2001:DB8:1:2::9', '2001:db8:1:2::/64'],
    ['the last line of a repeated header', '127.0.0.1', ['1.1.1.1', '3.3.3.3'], '3.3.3.3'],
    ['the last forwarded address on a unix socket', undefined, '1.1.1.1, 2.2.2.2', '2.2.2.2'],
    ['unknown on a unix socket without the header', undefined, undefined, 'unknown'],
    ['unknown on a unix socket when the last entry is not an IP', undefined, 'evil', 'unknown']
  ])('returns %s', (_name, remote, forwarded, expected) => {
    expect(clientIp(remote, forwarded)).toBe(expected)
  })
})
