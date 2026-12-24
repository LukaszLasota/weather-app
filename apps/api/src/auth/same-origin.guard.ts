import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common'
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http'
import { AccountsUnavailableError, CrossSiteRequestError } from './auth-errors.js'
import { AuthService } from './auth.service.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Whether a request comes from a page of ours. `same-site` is not enough:
 * other sites share our parent domain. Browsers that send no Sec-Fetch-Site
 * send Origin with every request that changes something.
 */
export function isSameOrigin(headers: IncomingHttpHeaders, origin: string): boolean {
  const site = headers['sec-fetch-site']
  if (site !== undefined) return site === 'same-origin'
  return headers.origin === origin
}

/** Lets a request that changes something through only when it comes from the site itself. */
@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<IncomingMessage>()
    if (SAFE_METHODS.has(request.method ?? '')) return true
    if (this.auth.origin === null) throw new AccountsUnavailableError()
    if (!isSameOrigin(request.headers, this.auth.origin)) throw new CrossSiteRequestError()
    return true
  }
}
