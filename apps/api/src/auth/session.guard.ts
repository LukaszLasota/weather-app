import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  createParamDecorator
} from '@nestjs/common'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { NotSignedInError, SessionNotFreshError } from './auth-errors.js'
import { AuthService, type Person } from './auth.service.js'
import { FRESH_SESSION_SECONDS } from './auth.js'

/** Who sent a request that passed SessionGuard. */
const signedIn = new WeakMap<IncomingMessage, Person>()

function personOf(context: ExecutionContext): Person {
  const person = signedIn.get(context.switchToHttp().getRequest<IncomingMessage>())
  if (!person) throw new Error('This route needs SessionGuard first')
  return person
}

/** Lets only a signed-in person through; their account is then @SignedIn(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp()
    const request = http.getRequest<IncomingMessage>()
    const { value: person, cookies } = await this.auth.person(request.headers)
    setCookies(http.getResponse<ServerResponse>(), cookies)
    if (!person) throw new NotSignedInError()
    signedIn.set(request, person)
    return true
  }
}

/** After SessionGuard: lets only someone who signed in a moment ago through. */
@Injectable()
export class FreshSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const age = Date.now() - personOf(context).signedInAt.getTime()
    if (age > FRESH_SESSION_SECONDS * 1000) throw new SessionNotFreshError()
    return true
  }
}

/** The account of the person signed in, on a route behind SessionGuard. */
export const SignedIn = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => personOf(context).account
)

/** The id of the session such a request came with. */
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => personOf(context).sessionId
)

export function setCookies(response: ServerResponse, cookies: string[]): void {
  if (cookies.length > 0) response.appendHeader('Set-Cookie', cookies)
}
