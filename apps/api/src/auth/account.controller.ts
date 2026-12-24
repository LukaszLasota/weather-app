import { Controller, Get, Header, UseGuards } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Account, AccountOptions } from '@weatherhub/shared'
import { ApiAccountErrors, ApiOkBody, ApiThrottled } from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { AuthService } from './auth.service.js'
import { SameOriginGuard } from './same-origin.guard.js'
import { SessionGuard, SignedIn } from './session.guard.js'

@ApiTags('account')
@UseGuards(SameOriginGuard)
@Controller('account')
export class AccountController {
  constructor(private readonly auth: AuthService) {}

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
}
