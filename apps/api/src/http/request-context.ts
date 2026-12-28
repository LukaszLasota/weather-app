import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { CacheOutcome } from '../observability/metrics.service.js'
import { clientIp } from './client-ip.js'
import { deviceOf } from './device.js'

/** Who asked, for logs, per-client limits and the list of a person's sessions. */
export interface RequestContext {
  /** A new UUID per request; an id sent by the client is not trusted. */
  requestId: string
  /** See clientIp: for limits only. */
  clientIp: string
  /** See deviceOf: kept with a session, never logged. */
  device: string | null
  /** The worst cache outcome of the entries the response was built from, for the request log. */
  cache?: CacheOutcome
}

const storage = new AsyncLocalStorage<RequestContext>()

/** The context of the request being served, also in work it started in the background. */
export function currentRequest(): RequestContext | undefined {
  return storage.getStore()
}

/** Express middleware that opens the context for the rest of the request. */
export function requestContextMiddleware(
  req: IncomingMessage,
  _res: ServerResponse,
  next: () => void
): void {
  const context: RequestContext = {
    requestId: randomUUID(),
    clientIp: clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for']),
    device: deviceOf(req.headers['user-agent'])
  }
  storage.run(context, next)
}

const OUTCOME_RANK: Record<CacheOutcome, number> = {
  hit: 0,
  stale: 1,
  miss: 2,
  refused: 3,
  error: 4
}

/** Notes a cache outcome on the current request; the worse one stays (error > refused > miss > stale > hit). */
export function noteCacheOutcome(outcome: CacheOutcome): void {
  const context = storage.getStore()
  if (!context) return
  if (!context.cache || OUTCOME_RANK[outcome] > OUTCOME_RANK[context.cache]) context.cache = outcome
}
