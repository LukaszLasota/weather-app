import { Injectable } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import type { IncomingMessage } from 'node:http'
import { clientIp } from './client-ip.js'
import { currentRequest } from './request-context.js'

/** The throttler, counting per client address (see clientIp), not per proxy. */
@Injectable()
export class IpThrottlerGuard extends ThrottlerGuard {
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
