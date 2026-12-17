import type { ExecutionContext } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { IpThrottlerGuard } from './ip-throttler.guard.js'

/** The guard's protected hooks, reached without a Nest app. */
interface Hooks {
  getTracker(req: Record<string, unknown>): Promise<string>
  generateKey(context: ExecutionContext, tracker: string, name: string): string
}

const guard = new IpThrottlerGuard([], {} as never, {} as never) as unknown as Hooks

describe('IpThrottlerGuard', () => {
  it('reads the client from the request when no context is open', async () => {
    const req = {
      socket: { remoteAddress: '127.0.0.1' },
      headers: { 'x-forwarded-for': '1.2.3.4' }
    }
    expect(await guard.getTracker(req)).toBe('1.2.3.4')
    expect(await guard.getTracker({})).toBe('unknown')
  })

  it('keys by throttler and client only, not by route', () => {
    const route = (name: string) =>
      ({ getClass: () => ({ name }), getHandler: () => ({ name: 'get' }) }) as ExecutionContext
    expect(guard.generateKey(route('A'), '1.2.3.4', 'default')).toBe(
      guard.generateKey(route('B'), '1.2.3.4', 'default')
    )
  })
})
