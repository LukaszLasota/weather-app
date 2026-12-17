import { type ExecutionContext, Injectable } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import type { IncomingMessage } from 'node:http'
import { clientIp } from './client-ip.js'
import { currentRequest } from './request-context.js'

/**
 * The throttler, counting per client address (see clientIp), not per proxy,
 * and per client across all limited routes: one budget of requests a minute,
 * not one per route. A per-route @Throttle with another limit would share
 * this counter too: give it its own throttler name.
 */
@Injectable()
export class IpThrottlerGuard extends ThrottlerGuard {
  protected override generateKey(
    _context: ExecutionContext,
    tracker: string,
    name: string
  ): string {
    return `${name}:${tracker}`
  }

  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const fromContext = currentRequest()?.clientIp
    if (fromContext) return Promise.resolve(fromContext)
    // Without the middleware (a route outside configureApp), read the request itself.
    const message = req as unknown as IncomingMessage
    return Promise.resolve(
      clientIp(message.socket?.remoteAddress, message.headers?.['x-forwarded-for'])
    )
  }
}
