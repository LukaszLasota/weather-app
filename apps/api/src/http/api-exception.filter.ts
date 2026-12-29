import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common'
import type { ApiError, ApiErrorCode } from '@weatherhub/shared'
import { STATUS_CODES } from 'node:http'
import { TooManyAttemptsError } from '../auth/attempt-limiter.js'
import {
  AccountMismatchError,
  AccountsUnavailableError,
  CrossSiteRequestError,
  InvalidTokenError,
  LastSignInMethodError,
  LeakedPasswordError,
  MailLimitedError,
  NotSignedInError,
  SessionNotFreshError,
  VersionConflictError,
  WeakPasswordError,
  WrongCredentialsError
} from '../auth/auth-errors.js'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { LoadedValueInvalidError } from '../cache/cached-fetcher.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { PlaceNotFoundError } from '../open-meteo/open-meteo.client.js'
import { PushFailedError, PushOffError, PushUnavailableError } from '../push/push-errors.js'
import { NO_STORE } from './cache-headers.js'
import { TooManyNewPlacesError } from './new-places-quota.js'
import { SourceError } from './source-error.js'

/** The bit of Express's response the filter uses. */
interface HttpResponse {
  headersSent: boolean
  end(): void
  status(code: number): HttpResponse
  setHeader(name: string, value: string | number): unknown
  json(body: unknown): void
}

interface Mapped {
  status: number
  body: unknown
  retryAt?: Date
}

/**
 * Turns every error into `{ statusCode, error, message }` with
 * `Cache-Control: no-store`. Our errors carry a code of `apiErrorCodeSchema`
 * in `error`, HTTP errors the status name. Logs carry error names, kinds,
 * codes and statuses only, never messages or causes: those can hold the cache
 * key, the source URL or a piece of its body.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name)

  constructor(private readonly clock: () => Date = () => new Date()) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<HttpResponse>()
    const { status, body, retryAt } = this.map(exception)
    // A response already on its way cannot change status: end it as it is.
    if (res.headersSent) {
      res.end()
      return
    }
    res.setHeader('Cache-Control', NO_STORE)
    if (retryAt) {
      const seconds = Math.ceil((retryAt.getTime() - this.clock().getTime()) / 1000)
      res.setHeader('Retry-After', Math.max(1, seconds))
    }
    res.status(status).json(body)
  }

  private map(exception: unknown): Mapped {
    if (exception instanceof HttpException) return fromHttpException(exception)
    if (exception instanceof BudgetExhaustedError)
      return ours(
        503,
        'budget_exhausted',
        'The weather source budget is used up',
        exception.retryAt
      )
    if (exception instanceof TooManyNewPlacesError)
      return ours(429, 'too_many_new_places', 'Too many new places, try later', exception.retryAt)
    if (exception instanceof PlaceNotFoundError)
      return ours(404, 'place_not_found', exception.message)
    if (exception instanceof NotSignedInError)
      return ours(401, 'not_signed_in', 'No one is signed in')
    if (exception instanceof CrossSiteRequestError)
      return ours(403, 'cross_site_request', 'This request must come from the site itself')
    if (exception instanceof SessionNotFreshError)
      return ours(403, 'session_not_fresh', 'Sign in again first')
    if (exception instanceof WrongCredentialsError)
      return ours(403, 'wrong_credentials', 'Wrong address or password')
    if (exception instanceof WeakPasswordError)
      return ours(400, 'weak_password', 'This password is too easy to guess')
    if (exception instanceof LeakedPasswordError)
      return ours(400, 'leaked_password', 'This password has leaked from another site')
    if (exception instanceof InvalidTokenError)
      return ours(400, 'invalid_token', 'The link is too old or was used')
    if (exception instanceof TooManyAttemptsError)
      return ours(429, 'too_many_attempts', 'Too many attempts, try later', exception.retryAt)
    if (exception instanceof MailLimitedError)
      return ours(503, 'mail_limited', 'No more mail can be sent now', exception.retryAt)
    if (exception instanceof AccountMismatchError)
      return ours(409, 'account_mismatch', 'Another account is signed in')
    if (exception instanceof LastSignInMethodError)
      return ours(409, 'last_sign_in_method', 'The account needs another way to sign in first')
    if (exception instanceof VersionConflictError) {
      const { status, body } = ours(409, 'version_conflict', 'Another device saved first')
      return { status, body: { ...body, current: exception.current } }
    }
    if (exception instanceof AccountsUnavailableError) {
      if (exception.code) this.logger.warn(`Accounts unavailable (${exception.code})`)
      return ours(503, 'accounts_unavailable', 'Accounts are not available now')
    }
    if (exception instanceof PushUnavailableError)
      return ours(503, 'push_unavailable', 'The site sends no notifications now')
    if (exception instanceof PushOffError)
      return ours(409, 'push_off', 'This device gets no notifications')
    if (exception instanceof PushFailedError) {
      this.logger.warn(`Push service ${exception.service}: ${exception.why}`)
      return ours(502, 'push_failed', 'The push service did not take the notification')
    }
    if (exception instanceof SourceError) {
      this.logger.warn(
        `${exception.source} ${exception.kind}${exception.status ? ` (HTTP ${exception.status})` : ''}`
      )
      return exception.kind === 'unavailable'
        ? ours(503, 'source_unavailable', 'The weather source is unavailable')
        : ours(502, 'source_error', 'The weather source sent a bad response')
    }
    if (exception instanceof StorageUnavailableError) {
      this.logger.warn(`Storage unavailable (${exception.code})`)
      return ours(503, 'source_unavailable', 'The weather source is unavailable')
    }
    if (exception instanceof LoadedValueInvalidError) {
      this.logger.warn('A loaded value did not match its schema')
      return ours(502, 'source_error', 'The weather source sent a bad response')
    }
    const name = exception instanceof Error ? exception.name : typeof exception
    // Stack frames only: the message, which can span lines (a failed query
    // with its parameters), is left out.
    const frames =
      exception instanceof Error
        ? exception.stack
            ?.split('\n')
            .filter((line) => /^\s+at /.test(line))
            .join('\n')
        : undefined
    this.logger.error(`Unhandled ${name}`, frames)
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: errorBody(500, statusName(500), 'Internal server error')
    }
  }
}

function ours(
  status: number,
  code: ApiErrorCode,
  message: string,
  retryAt?: Date
): Mapped & { body: ApiError } {
  return { status, body: errorBody(status, code, message), retryAt }
}

/**
 * Nest's errors keep their body, with `error` added when missing (the
 * throttler sends a plain string). A body without `statusCode` is the
 * route's own (the health check sends its usual shape with 503): kept as is.
 */
function fromHttpException(exception: HttpException): Mapped {
  const status = exception.getStatus()
  const response = exception.getResponse()
  if (typeof response === 'string')
    return { status, body: errorBody(status, statusName(status), response) }
  // Only the health check throws its own body today; a new route that does
  // must accept that its errors skip the shared shape.
  if (!('statusCode' in response)) return { status, body: response }
  return { status, body: { error: statusName(status), ...response } }
}

function errorBody(statusCode: number, error: string, message: string): ApiError {
  return { statusCode, error, message }
}

function statusName(status: number): string {
  return STATUS_CODES[status] ?? 'Error'
}
