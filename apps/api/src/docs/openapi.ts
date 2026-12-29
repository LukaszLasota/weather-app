import { applyDecorators, type INestApplication } from '@nestjs/common'
import {
  ApiBody,
  ApiOkResponse,
  ApiResponse,
  DocumentBuilder,
  SwaggerModule
} from '@nestjs/swagger'
import {
  accountDataConflictSchema,
  accountDataSchema,
  accountExportSchema,
  accountOptionsSchema,
  accountSaveSchema,
  accountSavedSchema,
  accountSessionsSchema,
  sessionRefSchema,
  accountSchema,
  airResponseSchema,
  airStationsResponseSchema,
  apiErrorSchema,
  climateArchiveListSchema,
  climateArchiveSchema,
  climateResponseSchema,
  countiesResponseSchema,
  forecastResponseSchema,
  mapCitiesResponseSchema,
  nearestGaugeResponseSchema,
  placeSchema,
  placeSearchResponseSchema,
  pushMoveSchema,
  pushOnSchema,
  pushResumeSchema,
  pushSettingsSaveSchema,
  pushSettingsSchema,
  pushStateSchema,
  riversResponseSchema,
  signInMethodsSchema,
  signInRedirectSchema,
  signInStartSchema,
  accountRefSchema,
  linkStartSchema,
  signUpSchema,
  emailConfirmationSchema,
  passwordSignInSchema,
  passwordForgottenSchema,
  passwordResetSchema,
  statusResponseSchema,
  warningsResponseSchema
} from '@weatherhub/shared'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { APP_CONFIG, type AppConfig } from '../config/config.js'
import { NO_STORE } from '../http/cache-headers.js'

/**
 * Response bodies, documented once as components and referenced by the
 * routes. Built from the shared Zod schemas the API and the front use, so the
 * docs cannot drift from what the API checks and returns.
 */
const components = {
  Account: accountSchema,
  AccountData: accountDataSchema,
  AccountDataConflict: accountDataConflictSchema,
  AccountExport: accountExportSchema,
  AccountOptions: accountOptionsSchema,
  AccountSave: accountSaveSchema,
  AccountSaved: accountSavedSchema,
  AccountSessions: accountSessionsSchema,
  SessionRef: sessionRefSchema,
  AirResponse: airResponseSchema,
  AirStationsResponse: airStationsResponseSchema,
  ForecastResponse: forecastResponseSchema,
  ClimateArchive: climateArchiveSchema,
  ClimateArchiveList: climateArchiveListSchema,
  ClimateResponse: climateResponseSchema,
  CountiesResponse: countiesResponseSchema,
  MapCitiesResponse: mapCitiesResponseSchema,
  NearestGaugeResponse: nearestGaugeResponseSchema,
  PlaceSearchResponse: placeSearchResponseSchema,
  Place: placeSchema,
  PushMove: pushMoveSchema,
  PushOn: pushOnSchema,
  PushSettings: pushSettingsSchema,
  PushResume: pushResumeSchema,
  PushSettingsSave: pushSettingsSaveSchema,
  PushState: pushStateSchema,
  RiversResponse: riversResponseSchema,
  SignInMethods: signInMethodsSchema,
  SignInRedirect: signInRedirectSchema,
  SignInStart: signInStartSchema,
  LinkStart: linkStartSchema,
  AccountRef: accountRefSchema,
  SignUp: signUpSchema,
  EmailConfirmation: emailConfirmationSchema,
  PasswordSignIn: passwordSignInSchema,
  PasswordForgotten: passwordForgottenSchema,
  PasswordReset: passwordResetSchema,
  StatusResponse: statusResponseSchema,
  WarningsResponse: warningsResponseSchema,
  ApiError: apiErrorSchema
}
type ComponentName = keyof typeof components

function ref(name: ComponentName): { $ref: string } {
  return { $ref: `#/components/schemas/${name}` }
}

/** A 200 response with a body from the shared schemas. */
export function ApiOkBody(name: ComponentName, description: string): MethodDecorator {
  return ApiOkResponse({ description, schema: ref(name) })
}

/** The photo of an account, or a 404 without one. */
export function ApiAvatar(): MethodDecorator {
  return applyDecorators(
    ApiOkResponse({
      description: 'The photo',
      content: { 'image/*': { schema: { type: 'string', format: 'binary' } } }
    }),
    ApiResponse({ status: 404, description: 'The account has none', schema: ref('ApiError') })
  )
}

/** A JSON body checked against a shared schema, with the errors of a bad one. */
export function ApiJsonBody(name: ComponentName): MethodDecorator {
  return applyDecorators(
    ApiBody({ schema: ref(name) }),
    ApiResponse({ status: 400, description: 'Invalid body', schema: ref('ApiError') }),
    ApiResponse({ status: 413, description: 'The body is too large', schema: ref('ApiError') })
  )
}

function retryAfter(description: string) {
  return { 'Retry-After': { description, schema: { type: 'integer' as const, minimum: 1 } } }
}

/** The 429 of a route the per-address limit counts, without other errors. */
export function ApiThrottled(): MethodDecorator {
  return ApiResponse({
    status: 429,
    description: 'Too many requests from this address',
    schema: ref('ApiError'),
    headers: retryAfter('Seconds to wait; always sent')
  })
}

/** The 429 of a route with a limit of its own on top. */
export function ApiTooManyAttempts(
  what = 'or too many attempts: from it, or wrong passwords for this account'
): MethodDecorator {
  return ApiResponse({
    status: 429,
    description: `Too many requests from this address, ${what} (\`too_many_attempts\`)`,
    schema: ref('ApiError'),
    headers: retryAfter('Seconds to wait; always sent')
  })
}

/** The 400 of a route that takes a new password. */
export function ApiWeakPassword(more = ''): MethodDecorator {
  return ApiResponse({
    status: 400,
    description: `Invalid body, or the password is too easy to guess (\`weak_password\`) or has leaked from another site (\`leaked_password\`)${more}`,
    schema: ref('ApiError')
  })
}

/** The 400 of a route that takes the token from a mail. */
export function ApiInvalidToken(): MethodDecorator {
  return ApiResponse({
    status: 400,
    description: 'Invalid body, or the link is too old or was used (`invalid_token`)',
    schema: ref('ApiError')
  })
}

/** The 503 of a route that sends a mail. */
export function ApiMailErrors(): MethodDecorator {
  return ApiResponse({
    status: 503,
    description:
      'Accounts are switched off or unavailable (`accounts_unavailable`), or all mail of the day has been sent (`mail_limited`)',
    schema: ref('ApiError'),
    headers: retryAfter('Seconds to wait; sent with `mail_limited` only')
  })
}

/** The 400 of a route that checks its query. */
export function ApiInvalidQuery(): MethodDecorator {
  return ApiResponse({
    status: 400,
    description: 'Invalid query or path',
    schema: ref('ApiError')
  })
}

/** The error responses of a route with a source that no call budget guards. */
export function ApiOpenSourceErrors(): MethodDecorator {
  return applyDecorators(
    ApiThrottled(),
    ApiResponse({
      status: 502,
      description: 'The source sent a bad response (`source_error`)',
      schema: ref('ApiError')
    }),
    ApiResponse({
      status: 503,
      description: 'The source is unavailable (`source_unavailable`)',
      schema: ref('ApiError')
    })
  )
}

/** The error responses of a route that reads our database only. */
export function ApiStorageErrors(): MethodDecorator {
  return applyDecorators(
    ApiThrottled(),
    ApiResponse({
      status: 503,
      description: 'The database is unavailable (`source_unavailable`)',
      schema: ref('ApiError')
    })
  )
}

/** The error responses of a route for the person who is signed in. */
export function ApiAccountErrors(): MethodDecorator {
  return applyDecorators(
    ApiThrottled(),
    ApiResponse({
      status: 401,
      description: 'No one is signed in (`not_signed_in`)',
      schema: ref('ApiError')
    }),
    ApiAccountsUnavailable()
  )
}

/** The 503 of the account routes: never a 401, so the front keeps what it has. */
export function ApiAccountsUnavailable(): MethodDecorator {
  return ApiResponse({
    status: 503,
    description:
      'Accounts are switched off, or the session could not be checked (`accounts_unavailable`)',
    schema: ref('ApiError')
  })
}

/** The 403 of a route that changes something. */
export function ApiSameOrigin(other = ''): MethodDecorator {
  return ApiResponse({
    status: 403,
    description: ['The request does not come from the site itself (`cross_site_request`)', other]
      .filter(Boolean)
      .join(', '),
    schema: ref('ApiError')
  })
}

/** The 409 of a route that names the account it means, and of a save that came second. */
export function ApiOtherAccount(conflict?: ComponentName): MethodDecorator {
  const mismatch = 'Another account is signed in (`account_mismatch`)'
  return ApiResponse({
    status: 409,
    ...(conflict
      ? {
          description: `${mismatch}, or another device saved first (\`version_conflict\`, with \`current\`)`,
          schema: { oneOf: [ref('ApiError'), ref(conflict)] }
        }
      : { description: mismatch, schema: ref('ApiError') })
  })
}

/** What can go wrong with notifications, on top of the errors of every account route. */
export function ApiPushErrors(route?: 'test'): MethodDecorator {
  const unavailable = ApiResponse({
    status: 503,
    description:
      'Accounts are switched off or unavailable (`accounts_unavailable`), or the site sends no notifications (`push_unavailable`)',
    schema: ref('ApiError')
  })
  if (!route) return unavailable
  return applyDecorators(
    unavailable,
    ApiTooManyAttempts('or too many tests for this account'),
    ApiResponse({
      status: 409,
      description:
        'Another account is signed in (`account_mismatch`), or this device gets no notifications (`push_off`), also when its browser has given them up',
      schema: ref('ApiError')
    }),
    ApiResponse({
      status: 502,
      description: 'The push service of the browser did not take it (`push_failed`)',
      schema: ref('ApiError')
    })
  )
}

/** The 409 of removing the only way to sign in. */
export function ApiLastSignInMethod(): MethodDecorator {
  return ApiResponse({
    status: 409,
    description: 'The account has no other way to sign in that works now (`last_sign_in_method`)',
    schema: ref('ApiError')
  })
}

/** The 404 of the place lookup. */
export function ApiPlaceNotFound(
  description = 'The source knows no place with this id (`place_not_found`)'
): MethodDecorator {
  return ApiResponse({
    status: 404,
    description,
    schema: ref('ApiError')
  })
}

/** The error responses of a route that may call the weather source. */
export function ApiSourceErrors(): MethodDecorator {
  const error = ref('ApiError')
  return applyDecorators(
    ApiInvalidQuery(),
    ApiResponse({
      status: 429,
      description:
        'Too many requests from this address, or too many new places or new searches (`too_many_new_places`)',
      schema: error,
      headers: retryAfter('Seconds to wait; always sent')
    }),
    ApiResponse({
      status: 502,
      description: 'The weather source sent a bad response (`source_error`)',
      schema: error
    }),
    ApiResponse({
      status: 503,
      description:
        'The weather source or the cache is unavailable (`source_unavailable`), or the call budget is used up (`budget_exhausted`)',
      schema: error,
      headers: retryAfter('Seconds to wait; sent with `budget_exhausted` only')
    })
  )
}

const DOCS_PATH = 'docs'

/**
 * The paths under /api/docs that Swagger UI loads. SwaggerModule serves the
 * whole swagger-ui-dist folder there; the rest (package.json, source maps,
 * READMEs, other bundles) has no use and is a 404.
 */
const UI_FILES = new Set([
  '/',
  '/index.html',
  '/swagger-ui-init.js',
  '/swagger-ui.css',
  '/swagger-ui-bundle.js',
  '/swagger-ui-standalone-preset.js',
  '/favicon-16x16.png',
  '/favicon-32x32.png'
])

function onlyUiFiles(
  req: IncomingMessage & { path: string },
  res: ServerResponse,
  next: () => void
): void {
  if (UI_FILES.has(req.path)) {
    next()
    return
  }
  res.statusCode = 404
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', NO_STORE)
  res.end(JSON.stringify({ statusCode: 404, error: 'Not Found', message: 'Not Found' }))
}

/**
 * Serves Swagger UI at /api/docs and the OpenAPI document at /api/docs-json.
 * Both are plain HTTP routes outside the controllers, so the throttler does
 * not count them. The document is built on the first request, then kept.
 */
export function setupOpenApi(app: INestApplication): void {
  app.use(`/api/${DOCS_PATH}`, onlyUiFiles)
  const { version } = app.get<AppConfig>(APP_CONFIG)
  const config = new DocumentBuilder()
    .setTitle('WeatherHub API')
    .setDescription(
      'Weather forecasts and place search, served from a cache in front of Open-Meteo (CC BY 4.0), and warnings and river levels for Poland from IMGW-PIB (processed). Units are metric.'
    )
    .setVersion(version)
    .build()
  SwaggerModule.setup(
    DOCS_PATH,
    app,
    () => {
      const document = SwaggerModule.createDocument(app, config)
      document.components ??= {}
      document.components.schemas = { ...document.components.schemas, ...componentSchemas() }
      return document
    },
    { useGlobalPrefix: true, raw: ['json'], customSiteTitle: 'WeatherHub API' }
  )
}

function componentSchemas(): Record<string, object> {
  return Object.fromEntries(
    Object.entries(components).map(([name, schema]) => [
      name,
      z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'output' })
    ])
  )
}
