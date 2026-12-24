import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards
} from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Account,
  type SignInMethods,
  type SignInProviderParams,
  type SignInRedirect,
  type AccountRef,
  type LinkStart,
  signInProviderParamsSchema,
  accountRefSchema,
  linkStartSchema
} from '@weatherhub/shared'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ApiAccountErrors,
  ApiInvalidQuery,
  ApiJsonBody,
  ApiLastSignInMethod,
  ApiOkBody,
  ApiOtherAccount,
  ApiSameOrigin
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { AccountStore } from './account-store.js'
import { AccountMismatchError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { FreshSessionGuard, SessionGuard, SignedIn, setCookies } from './session.guard.js'

const NOT_FRESH = 'or the sign-in is too long ago (`session_not_fresh`)'

/** The ways to sign in to one account. Changing them needs a sign-in from a moment ago. */
@ApiTags('account')
@UseGuards(SameOriginGuard, SessionGuard)
@Controller('account/sign-in-methods')
export class SignInMethodsController {
  constructor(
    private readonly auth: AuthService,
    private readonly store: AccountStore
  ) {}

  /** GET /api/account/sign-in-methods */
  @Get()
  @ApiOperation({ operationId: 'getSignInMethods', summary: 'The ways to sign in to the account' })
  @ApiOkBody('SignInMethods', 'The oldest first')
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  list(@SignedIn() account: Account): Promise<SignInMethods> {
    return this.store.signInMethods(account.id)
  }

  /** POST /api/account/sign-in-methods/:provider */
  @Post(':provider')
  @HttpCode(200)
  @UseGuards(FreshSessionGuard)
  @ApiOperation({
    operationId: 'linkSignInMethod',
    summary: 'Starts adding Google or GitHub to the account',
    description:
      'Needs a sign-in from the last 10 minutes, and the same e-mail address at the provider. Open the `url` of the answer in the same browser within 10 minutes.'
  })
  @ApiJsonBody('LinkStart')
  @ApiOkBody('SignInRedirect', 'The page of the provider to open')
  @ApiSameOrigin(NOT_FRESH)
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async link(
    @SignedIn() account: Account,
    @Param({ schema: signInProviderParamsSchema }) { provider }: SignInProviderParams,
    @Body({ schema: linkStartSchema }) { lang, accountId }: LinkStart,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<SignInRedirect> {
    if (accountId !== account.id) throw new AccountMismatchError()
    const { value: url, cookies } = await this.auth.startLinking(request.headers, provider, lang)
    setCookies(response, cookies)
    return { url }
  }

  /** DELETE /api/account/sign-in-methods/:provider?accountId= */
  @Delete(':provider')
  @HttpCode(204)
  @UseGuards(FreshSessionGuard)
  @ApiOperation({
    operationId: 'removeSignInMethod',
    summary: 'Removes Google or GitHub from the account',
    description: 'Needs a sign-in from the last 10 minutes. Takes the photo from there along.'
  })
  @ApiNoContentResponse({ description: 'It no longer signs in to this account' })
  @ApiInvalidQuery()
  @ApiSameOrigin(NOT_FRESH)
  @ApiLastSignInMethod()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  remove(
    @SignedIn() account: Account,
    @Param({ schema: signInProviderParamsSchema }) { provider }: SignInProviderParams,
    @Query({ schema: accountRefSchema }) { accountId }: AccountRef
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    return this.store.removeProvider(account.id, provider, this.auth.options())
  }
}
