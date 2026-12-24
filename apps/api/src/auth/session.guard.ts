import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  createParamDecorator
} from '@nestjs/common'
import type { Account } from '@weatherhub/shared'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { NotSignedInError } from './auth-errors.js'
import { AuthService } from './auth.service.js'

/** Who sent a request that passed SessionGuard. */
const signedIn = new WeakMap<IncomingMessage, Account>()

/** Lets only a signed-in person through; their account is then @SignedIn(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp()
    const request = http.getRequest<IncomingMessage>()
    const { value: account, cookies } = await this.auth.account(request.headers)
    setCookies(http.getResponse<ServerResponse>(), cookies)
    if (!account) throw new NotSignedInError()
    signedIn.set(request, account)
    return true
  }
}

/** The account of the person signed in, on a route behind SessionGuard. */
export const SignedIn = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const account = signedIn.get(context.switchToHttp().getRequest<IncomingMessage>())
  if (!account) throw new Error('@SignedIn() needs SessionGuard on the route')
  return account
})

export function setCookies(response: ServerResponse, cookies: string[]): void {
  if (cookies.length > 0) response.appendHeader('Set-Cookie', cookies)
}
