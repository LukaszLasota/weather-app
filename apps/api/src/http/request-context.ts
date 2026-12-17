import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { clientIp } from './client-ip.js'

/** Who asked, for logs and per-client limits. */
export interface RequestContext {
  /** A new UUID per request; an id sent by the client is not trusted. */
  requestId: string
  /** See clientIp: for limits only. */
  clientIp: string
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
    clientIp: clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'])
  }
  storage.run(context, next)
}
