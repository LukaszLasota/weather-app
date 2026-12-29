import { Body, Controller, Get, Header, HttpCode, Post, Res, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Account,
  type AccountSessions,
  type SessionRef,
  sessionRefSchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import {
  ApiAccountErrors,
  ApiJsonBody,
  ApiOkBody,
  ApiOtherAccount,
  ApiSameOrigin
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { AccountStore } from './account-store.js'
import { AccountMismatchError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { CurrentSession, SessionGuard, SignedIn, setCookies } from './session.guard.js'

/** Where one account is signed in. An answer never holds the key of a session, only its id. */
@ApiTags('account')
@UseGuards(SameOriginGuard, SessionGuard)
@Controller('account/sessions')
export class SessionsController {
  constructor(
    private readonly auth: AuthService,
    private readonly store: AccountStore
  ) {}

  /** GET /api/account/sessions */
  @Get()
  @ApiOperation({
    operationId: 'getSessions',
    summary: 'The devices the account is signed in on',
    description:
      'Also those signed out by a long absence that still get notifications (`expired`): ending such a session turns them off.'
  })
  @ApiOkBody(
    'AccountSessions',
    'This device first, then `expired` ones, then those used last; 50 at most'
  )
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  list(
    @SignedIn() account: Account,
    @CurrentSession() sessionId: string
  ): Promise<AccountSessions> {
    return this.store.sessionsOf(account.id, sessionId)
  }

  /**
   * POST /api/account/sessions/end. The id goes in the body, not in the
   * address: addresses end up in the access log of the web server.
   */
  @Post('end')
  @HttpCode(204)
  @ApiOperation({ operationId: 'endSession', summary: 'Signs one device out' })
  @ApiJsonBody('SessionRef')
  @ApiNoContentResponse({ description: 'Signed out, also when that session had ended before' })
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async end(
    @SignedIn() account: Account,
    @CurrentSession() current: string,
    @Body({ schema: sessionRefSchema }) { accountId, sessionId }: SessionRef,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.store.endSession(account.id, sessionId)
    if (sessionId === current) setCookies(response, await this.auth.clearCookies())
  }
}
