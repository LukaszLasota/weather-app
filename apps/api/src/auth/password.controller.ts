import { Body, Controller, Header, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type EmailConfirmation,
  type PasswordForgotten,
  type PasswordReset,
  type PasswordSignIn,
  type SignUp,
  emailConfirmationSchema,
  passwordForgottenSchema,
  passwordResetSchema,
  passwordSignInSchema,
  signUpSchema
} from '@weatherhub/shared'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  ApiInvalidToken,
  ApiJsonBody,
  ApiMailErrors,
  ApiAccountsUnavailable,
  ApiSameOrigin,
  ApiTooManyAttempts,
  ApiWeakPassword
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { currentRequest } from '../http/request-context.js'
import { AuthService } from './auth.service.js'
import { PasswordService } from './password.service.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { setCookies } from './session.guard.js'

const WRONG = 'or the address or the password is wrong (`wrong_credentials`)'
const client = () => currentRequest()?.clientIp ?? 'unknown'

/** Accounts with an e-mail address and a password. */
@ApiTags('account')
@UseGuards(SameOriginGuard)
@Controller('auth/password')
export class PasswordController {
  constructor(
    private readonly passwords: PasswordService,
    private readonly auth: AuthService
  ) {}

  /** POST /api/auth/password/sign-up */
  @Post('sign-up')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'signUp',
    summary: 'Opens an account that waits for its address to be confirmed',
    description:
      'The answer never says whether the address has an account; the mail does. A newer sign-up with the same address replaces one that still waits.'
  })
  @ApiJsonBody('SignUp')
  @ApiNoContentResponse({ description: 'A mail is on its way, unless the address got too many' })
  @ApiWeakPassword()
  @ApiSameOrigin()
  @ApiTooManyAttempts()
  @ApiMailErrors()
  @Header('Cache-Control', NO_STORE)
  signUp(@Body({ schema: signUpSchema }) body: SignUp): Promise<void> {
    return this.passwords.signUp(body, client())
  }

  /** POST /api/auth/password/confirm */
  @Post('confirm')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'confirmEmail',
    summary: 'Confirms the address of a new account and signs in',
    description: 'With the token from the mail and the password chosen when signing up.'
  })
  @ApiJsonBody('EmailConfirmation')
  @ApiNoContentResponse({ description: 'Confirmed and signed in' })
  @ApiInvalidToken()
  @ApiSameOrigin('or the password is wrong (`wrong_credentials`)')
  @ApiTooManyAttempts()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  async confirm(
    @Body({ schema: emailConfirmationSchema }) body: EmailConfirmation,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    await this.open(await this.passwords.confirm(body, client()), request, response)
  }

  /** POST /api/auth/password/sign-in */
  @Post('sign-in')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'signInWithPassword',
    summary: 'Signs in with a password',
    description:
      'An account whose address is not confirmed yet gets the answer of a wrong password.'
  })
  @ApiJsonBody('PasswordSignIn')
  @ApiNoContentResponse({ description: 'Signed in' })
  @ApiSameOrigin(WRONG)
  @ApiTooManyAttempts()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  async signIn(
    @Body({ schema: passwordSignInSchema }) body: PasswordSignIn,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    await this.open(await this.passwords.signIn(body, client()), request, response)
  }

  /** POST /api/auth/password/forgot */
  @Post('forgot')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'forgotPassword',
    summary: 'Sends a link for a new password',
    description:
      'The answer never says whether the address has an account. Also for setting the first password of an account opened with Google or GitHub.'
  })
  @ApiJsonBody('PasswordForgotten')
  @ApiNoContentResponse({ description: 'A mail is on its way, if the address has an account' })
  @ApiSameOrigin()
  @ApiTooManyAttempts()
  @ApiMailErrors()
  @Header('Cache-Control', NO_STORE)
  forgot(@Body({ schema: passwordForgottenSchema }) body: PasswordForgotten): Promise<void> {
    return this.passwords.forgot(body, client())
  }

  /** POST /api/auth/password/reset */
  @Post('reset')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'resetPassword',
    summary: 'Sets a new password and signs out every device',
    description:
      'With the token from the mail, which works for an hour and once. A mail tells the owner.'
  })
  @ApiJsonBody('PasswordReset')
  @ApiNoContentResponse({ description: 'The new password works; no one is signed in' })
  @ApiWeakPassword(', or the link is too old or was used (`invalid_token`)')
  @ApiSameOrigin()
  @ApiTooManyAttempts()
  @ApiAccountsUnavailable()
  @Header('Cache-Control', NO_STORE)
  reset(@Body({ schema: passwordResetSchema }) body: PasswordReset): Promise<void> {
    return this.passwords.reset(body, client())
  }

  /** Gives the browser its new session, and ends the one it had before. */
  private async open(
    cookies: string[],
    request: IncomingMessage,
    response: ServerResponse
  ): Promise<void> {
    await this.auth.endReplaced(request.headers, cookies)
    setCookies(response, cookies)
  }
}
