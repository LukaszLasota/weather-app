import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common'
import { setupOpenApi } from './docs/openapi.js'
import { ApiExceptionFilter } from './http/api-exception.filter.js'
import { requestContextMiddleware } from './http/request-context.js'
import { requestLogMiddleware } from './observability/request-log.middleware.js'

/** App settings shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api')
  // First, so the throttler and everything after it see the request context.
  app.use(requestContextMiddleware)
  app.use(requestLogMiddleware)
  // Checks route arguments against the Zod schema in their decorator (@Query({ schema })).
  app.useGlobalPipes(new StandardSchemaValidationPipe())
  app.useGlobalFilters(new ApiExceptionFilter())
  setupOpenApi(app)
}
