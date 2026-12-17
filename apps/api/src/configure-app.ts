import type { INestApplication } from '@nestjs/common'
import { requestContextMiddleware } from './http/request-context.js'

/** App settings shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api')
  // First, so the throttler and everything after it see the request context.
  app.use(requestContextMiddleware)
}
