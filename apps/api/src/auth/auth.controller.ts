import { Controller, Header, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ApiAccountErrors,
  ApiAccountsUnavailable,
  ApiSameOrigin,
  ApiThrottled
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { NotSignedInError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { setCookies } from './session.guard.js'

/**
 * Signing in and out. Better Auth brings about thirty routes of its own;
 * only the ones written out here exist, so an update cannot open another.
 */
@ApiTags('account')
@UseGuards(SameOriginGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** POST /api/auth/sign-out */
  @Post('sign-out')
  @HttpCode(204)
  @ApiOperation({ operationId: 'signOut', summary: 'Signs out on this device' })
  @ApiNoContentResponse({ description: 'Signed out, also when no one was signed in' })
  @ApiThrottled()
  @ApiSameOrigin()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  async signOut(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    setCookies(response, (await this.auth.signOut(request.headers)).cookies)
  }

  /** POST /api/auth/sign-out-everywhere */
  @Post('sign-out-everywhere')
  @HttpCode(204)
  @ApiOperation({ operationId: 'signOutEverywhere', summary: 'Signs out on every device' })
  @ApiNoContentResponse({ description: 'Every session of this account has ended' })
  @ApiSameOrigin()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async signOutEverywhere(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    const { value: signedIn, cookies } = await this.auth.signOutEverywhere(request.headers)
    setCookies(response, cookies)
    if (!signedIn) throw new NotSignedInError()
  }
}
