import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Put,
  Query,
  Res,
  StreamableFile,
  UseGuards
} from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Account,
  type AccountData,
  type AccountExport,
  type AccountOptions,
  type AccountSave,
  type AccountSaved,
  type AccountRef,
  accountSaveSchema,
  accountRefSchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import {
  ApiAccountErrors,
  ApiAvatar,
  ApiJsonBody,
  ApiInvalidQuery,
  ApiOkBody,
  ApiOtherAccount,
  ApiSameOrigin,
  ApiThrottled
} from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { AccountStore } from './account-store.js'
import { AccountMismatchError } from './auth-errors.js'
import { AuthService } from './auth.service.js'
import { AvatarStore } from './avatar-store.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { FreshSessionGuard, SessionGuard, SignedIn, setCookies } from './session.guard.js'

@ApiTags('account')
@UseGuards(SameOriginGuard)
@Controller('account')
export class AccountController {
  constructor(
    private readonly auth: AuthService,
    private readonly store: AccountStore,
    private readonly avatars: AvatarStore
  ) {}

  /** GET /api/account */
  @Get()
  @UseGuards(SessionGuard)
  @ApiOperation({ operationId: 'getAccount', summary: 'The person who is signed in' })
  @ApiOkBody('Account', 'The account')
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  account(@SignedIn() account: Account): Account {
    return account
  }

  /** GET /api/account/options */
  @Get('options')
  @ApiOperation({
    operationId: 'getAccountOptions',
    summary: 'The ways to sign in that work now',
    description: 'All false while accounts are off. Needs no session.'
  })
  @ApiOkBody('AccountOptions', 'The ways to sign in')
  @ApiThrottled()
  @Header('Cache-Control', NO_STORE)
  options(): AccountOptions {
    return this.auth.options()
  }

  /** DELETE /api/account?accountId= */
  @Delete()
  @HttpCode(204)
  @UseGuards(SessionGuard, FreshSessionGuard)
  @ApiOperation({
    operationId: 'deleteAccount',
    summary: 'Deletes the account and everything kept for it, at once',
    description: 'Needs a sign-in from the last 10 minutes.'
  })
  @ApiNoContentResponse({ description: 'The account is gone, and every device signed out' })
  @ApiInvalidQuery()
  @ApiSameOrigin('or the sign-in is too long ago (`session_not_fresh`)')
  @ApiOtherAccount()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async remove(
    @SignedIn() account: Account,
    @Query({ schema: accountRefSchema }) { accountId }: AccountRef,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    if (accountId !== account.id) throw new AccountMismatchError()
    await this.store.remove(account.id)
    setCookies(response, await this.auth.clearCookies())
  }

  /** GET /api/account/avatar */
  @Get('avatar')
  @UseGuards(SessionGuard)
  @ApiOperation({
    operationId: 'getAccountAvatar',
    summary: 'The photo of the person who is signed in',
    description: 'Our own copy of the photo at Google or GitHub, 96 pixels wide.'
  })
  @ApiAvatar()
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cross-Origin-Resource-Policy', 'same-origin')
  async avatar(@SignedIn() account: Account): Promise<StreamableFile> {
    const avatar = await this.avatars.read(account.id)
    if (!avatar) throw new NotFoundException()
    const { type, content } = avatar
    return new StreamableFile(content, { type, length: content.length })
  }

  /** GET /api/account/data */
  @Get('data')
  @UseGuards(SessionGuard)
  @ApiOperation({ operationId: 'getAccountData', summary: 'Saved places, settings and dashboard' })
  @ApiOkBody(
    'AccountData',
    'The saved places, settings and dashboard; version 0 when there are none yet'
  )
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  data(@SignedIn() account: Account): Promise<AccountData> {
    return this.store.read(account.id)
  }

  /** PUT /api/account/data */
  @Put('data')
  @UseGuards(SessionGuard)
  @ApiOperation({
    operationId: 'putAccountData',
    summary: 'Saves the places, settings and dashboard',
    description:
      'Without `dashboard` the saved one stays. Send the version you changed and a new `saveId`. When another device saved meanwhile, the answer is 409 with what it saved in `current`: join the two and send again with that version. After a lost answer, look for the `saveId` in `saves`.'
  })
  @ApiJsonBody('AccountSave')
  @ApiOkBody('AccountSaved', 'Saved, under this version')
  @ApiSameOrigin()
  @ApiOtherAccount('AccountDataConflict')
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  async save(
    @SignedIn() account: Account,
    @Body({ schema: accountSaveSchema }) save: AccountSave
  ): Promise<AccountSaved> {
    if (save.accountId !== account.id) throw new AccountMismatchError()
    return this.store.write(save)
  }

  /** GET /api/account/export */
  @Get('export')
  @UseGuards(SessionGuard)
  @ApiOperation({
    operationId: 'exportAccount',
    summary: 'Everything kept for the account, as a file'
  })
  @ApiOkBody(
    'AccountExport',
    'The profile, the ways to sign in, the sessions, places, settings and dashboard'
  )
  @ApiAccountErrors()
  @Header('Cache-Control', NO_STORE)
  @Header('Content-Disposition', 'attachment; filename="weatherhub-account.json"')
  export(@SignedIn() account: Account): Promise<AccountExport> {
    return this.store.exportOf(account)
  }
}
