import { Body, Controller, Get, Header, HttpCode, Post, Put, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Account,
  type AccountRef,
  type PushMove,
  type PushOn,
  type PushSettings,
  type PushResume,
  type PushSettingsSave,
  type PushState,
  accountRefSchema,
  pushMoveSchema,
  pushOnSchema,
  pushResumeSchema,
  pushSettingsSaveSchema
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
  ApiSameOrigin,
  ApiThrottled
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
    summary: 'Whether this device gets notifications, what about, and the key to subscribe with'
  })
  @ApiOkBody('PushState', '`publicKey` is null while the site sends no notifications')
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  state(@SignedIn() account: Account, @CurrentSession() sessionId: string): Promise<PushState> {
    return this.push.state(account.id, sessionId)
  }

  /** PUT /api/account/push/settings */
  @Put('settings')
  @ApiOperation({
    operationId: 'savePushSettings',
    summary: 'What notifications are about, on every device of the account',
    description:
      'What is left out stays as it is; of two saves of the same thing the last one counts. A warning is sent once to each device, and again only when its level goes up or it outlasts the end it was sent with; from 22:00 to 7:00 in Poland only warnings of level 3 are.'
  })
  @ApiJsonBody('PushSettingsSave')
  @ApiOkBody('PushSettings', 'What they are about from now on')
  @ApiPushErrors()
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async choose(
    @SignedIn() account: Account,
    @Body({ schema: pushSettingsSaveSchema }) { accountId, settings }: PushSettingsSave
  ): Promise<PushSettings> {
    if (accountId !== account.id) throw new AccountMismatchError()
    return this.push.choose(account.id, settings)
  }

  /** PUT /api/account/push */
  @Put()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'turnPushOn',
    summary: 'Turns notifications on for this device',
    description:
      'Until this device signs out or is signed out; a session that ends by itself, 30 days after the last visit, does not end them. A browser has one address: what it had before is replaced.'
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

  /** POST /api/account/push/resume */
  @Post('resume')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'resumePush',
    summary: 'Tells what this browser is still subscribed to',
    description:
      'Notifications that went on after the session before had ended by itself now belong to this one, and those of someone else in this browser end. Turns nothing on: an address that is not known changes nothing.'
  })
  @ApiJsonBody('PushResume')
  @ApiNoContentResponse({ description: 'Put right, also when there was nothing to do' })
  @ApiSameOrigin()
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async resume(
    @SignedIn() account: Account,
    @CurrentSession() sessionId: string,
    @Body({ schema: pushResumeSchema }) { accountId, publicKey, target }: PushResume
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.push.resume(account.id, sessionId, publicKey, target)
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

/** For the service worker of a browser, which may have no session any more. */
@ApiTags('account')
@UseGuards(SameOriginGuard)
@Controller('push')
export class PushAddressController {
  constructor(private readonly push: PushService) {}

  /** PUT /api/push/address */
  @Put('address')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'movePush',
    summary: 'A browser that gets notifications has another address now',
    description:
      'Needs no session: the address before, which only the browser and we know, tells which device it is. The answer does not say whether we know it.'
  })
  @ApiJsonBody('PushMove')
  @ApiNoContentResponse({ description: 'Notifications go to the new address, if they went before' })
  @ApiPushErrors()
  @ApiSameOrigin()
  @ApiThrottled()
  @Header('Cache-Control', NO_STORE)
  async move(@Body({ schema: pushMoveSchema }) { before, target }: PushMove): Promise<void> {
    await this.push.move(before, target)
  }
}
