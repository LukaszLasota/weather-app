import { ConsoleLogger } from '@nestjs/common'
import { currentRequest } from '../http/request-context.js'

type JsonLogObject = ReturnType<ConsoleLogger['getJsonLogObject']>

/**
 * Nest's logger, one JSON object per line. A line logged in a request's
 * async context (a warning about the source, say) also carries that
 * request's `requestId`, so it can be matched with the request's own line.
 * That includes work the request started in the background, such as a cache
 * refresh, which can log after the request's own line.
 */
export class AppLogger extends ConsoleLogger {
  constructor() {
    super({ json: true })
  }

  protected override getJsonLogObject(
    ...args: Parameters<ConsoleLogger['getJsonLogObject']>
  ): JsonLogObject {
    const record = super.getJsonLogObject(...args)
    const requestId = currentRequest()?.requestId
    // The request's own line already holds it in `message`.
    const message: unknown = record.message
    const hasId = typeof message === 'object' && message !== null && 'requestId' in message
    return requestId === undefined || hasId ? record : { ...record, requestId }
  }
}
