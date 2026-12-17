import { Logger } from '@nestjs/common'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { currentRequest } from '../http/request-context.js'

const logger = new Logger('Request')

/** Express sets `route` on a request a route matched. */
type RoutedRequest = IncomingMessage & { route?: { path?: unknown } }

/**
 * Sends `X-Request-Id` with every response and logs one line per request
 * once it ends: `{ requestId, method, route, status, durationMs, cache?, aborted? }`.
 * A client that left before the answer gives `status: null, aborted: true`.
 * `route` is the matched route's pattern (`/api/places/search`, or `*path`
 * for Nest's not-found route), null for a response no route sent (the Swagger
 * UI files); never the URL, its query string or the client address,
 * which can carry a typed city or identify a person. `cache` is the worst
 * cache outcome the response was built from, when it used the cache.
 * Runs after requestContextMiddleware.
 */
export function requestLogMiddleware(
  req: RoutedRequest,
  res: ServerResponse,
  next: () => void
): void {
  const context = currentRequest()
  const started = process.hrtime.bigint()
  if (context) res.setHeader('X-Request-Id', context.requestId)
  res.once('close', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6
    logger.log({
      requestId: context?.requestId,
      method: req.method,
      route: typeof req.route?.path === 'string' ? req.route.path : null,
      // No status was sent when the client left before the answer.
      status: res.headersSent ? res.statusCode : null,
      durationMs: Math.round(durationMs * 10) / 10,
      ...(context?.cache && { cache: context.cache }),
      // The client went away before the response was sent in full.
      ...(!res.writableFinished && { aborted: true })
    })
  })
  next()
}
