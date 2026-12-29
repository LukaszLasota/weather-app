import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Redirect,
  Req,
  Res,
  UseGuards
} from '@nestjs/common'
import { ApiFoundResponse, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type AccountRef,
  type SignInProviderParams,
  type SignInRedirect,
  type SignInStart,
  accountRefSchema,
  signInProviderParamsSchema,
  signInStartSchema
} from '@weatherhub/shared'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ApiAccountErrors,
  ApiAccountsUnavailable,
  ApiInvalidQuery,
  ApiJsonBody,
  ApiOkBody,
  ApiOtherAccount,
  ApiSameOrigin,
  ApiThrottled
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { NotSignedInError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { AvatarStore } from './avatar-store.js'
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
  constructor(
    private readonly auth: AuthService,
    private readonly avatars: AvatarStore
  ) {}

  /** POST /api/auth/sign-in/:provider */
  @Post('sign-in/:provider')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'startSignIn',
    summary: 'Starts a sign-in with Google or GitHub',
    description: 'Open the `url` of the answer in the same browser within 10 minutes.'
  })
  @ApiJsonBody('SignInStart')
  @ApiOkBody('SignInRedirect', 'The page of the provider to open')
  @ApiThrottled()
  @ApiSameOrigin()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  async startSignIn(
    @Param({ schema: signInProviderParamsSchema }) { provider }: SignInProviderParams,
    @Body({ schema: signInStartSchema }) { lang }: SignInStart,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<SignInRedirect> {
    const { value: url, cookies } = await this.auth.startSignIn(provider, lang)
    setCookies(response, cookies)
    return { url }
  }

  /** GET /api/auth/callback/:provider: Google and GitHub know this address by heart. */
  @Get('callback/:provider')
  @Redirect()
  @ApiOperation({
    operationId: 'finishSignIn',
    summary: 'Where Google and GitHub send people back to',
    description:
      'Not for calling from code. Signs in, or links the provider to the account, and opens a page of the site; when that fails, with one of our own codes in `?error=`.'
  })
  @ApiFoundResponse({ description: 'To the account page, or back with `?error=`' })
  @ApiInvalidQuery()
  @ApiThrottled()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  async finishSignIn(
    @Param({ schema: signInProviderParamsSchema }) { provider }: SignInProviderParams,
    @Query() query: Record<string, unknown>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<{ url: string }> {
    const { value, cookies } = await this.auth.finishAtProvider(provider, query, request.headers)
    if (value.picture) await this.avatars.refresh(value.picture)
    if (value.signedIn) await this.auth.endReplaced(request.headers, cookies)
    setCookies(response, cookies)
    return { url: value.location }
  }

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
  @ApiJsonBody('AccountRef')
  @ApiNoContentResponse({ description: 'Every session of this account has ended' })
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async signOutEverywhere(
    @Body({ schema: accountRefSchema }) { accountId }: AccountRef,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    const { value: signedIn, cookies } = await this.auth.signOutEverywhere(
      request.headers,
      accountId
    )
    setCookies(response, cookies)
    if (!signedIn) throw new NotSignedInError()
  }
}
