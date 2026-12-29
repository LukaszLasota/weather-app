import { Body, Controller, Get, Header, HttpCode, Post, Put, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Account,
  type AccountRef,
  type PushOn,
  type PushState,
  accountRefSchema,
  pushOnSchema
} from '@weatherhub/shared'
import { AccountMismatchError } from '../auth/auth-errors.js'
import { SameOriginGuard } from '../auth/same-origin.guard.js'
import { CurrentSession, SessionGuard, SignedIn } from '../auth/session.guard.js'
import {
  ApiAccountErrors,
  ApiJsonBody,
  ApiOkBody,
  ApiOtherAccount,
  ApiPushErrors,
  ApiSameOrigin
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { PushService } from './push.service.js'

/** Notifications on the device someone is signed in on. */
@ApiTags('account')
@UseGuards(SameOriginGuard, SessionGuard)
@Controller('account/push')
export class PushController {
  constructor(private readonly push: PushService) {}

  /** GET /api/account/push */
  @Get()
  @ApiOperation({
    operationId: 'getPush',
    summary: 'Whether this device gets notifications, and the key to subscribe with'
  })
  @ApiOkBody('PushState', '`publicKey` is null while the site sends no notifications')
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  state(@CurrentSession() sessionId: string): Promise<PushState> {
    return this.push.state(sessionId)
  }

  /** PUT /api/account/push */
  @Put()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'turnPushOn',
    summary: 'Turns notifications on for this device',
    description:
      'Ends with the session, however that ends. A browser has one address: what it had before is replaced.'
  })
  @ApiJsonBody('PushOn')
  @ApiNoContentResponse({ description: 'This device gets notifications' })
  @ApiPushErrors()
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async turnOn(
    @SignedIn() account: Account,
    @CurrentSession() sessionId: string,
    @Body({ schema: pushOnSchema }) { accountId, lang, target }: PushOn
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.push.turnOn(account.id, sessionId, lang, target)
  }

  /** POST /api/account/push/off */
  @Post('off')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'turnPushOff',
    summary: 'Turns notifications off for this device'
  })
  @ApiJsonBody('AccountRef')
  @ApiNoContentResponse({ description: 'Off, also when they were off before' })
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async turnOff(
    @SignedIn() account: Account,
    @CurrentSession() sessionId: string,
    @Body({ schema: accountRefSchema }) { accountId }: AccountRef
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.push.turnOff(sessionId)
  }

  /** POST /api/account/push/test */
  @Post('test')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'testPush',
    summary: 'Sends this device a test notification',
    description:
      'After 10 seconds, so that there is time to close the app. The answer comes after that; the notification also goes out when nobody waits for it. At most 5 a minute and 30 an hour for an account, and 10 waiting at once for everyone.'
  })
  @ApiJsonBody('AccountRef')
  @ApiNoContentResponse({ description: 'The push service of the browser has taken it' })
  @ApiPushErrors('test')
  @ApiSameOrigin()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async test(
    @SignedIn() account: Account,
    @CurrentSession() sessionId: string,
    @Body({ schema: accountRefSchema }) { accountId }: AccountRef
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.push.sendTest(account.id, sessionId)
  }
}
