import { type DynamicModule, Module } from '@nestjs/common'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE } from '../db/database.module.js'
import { AccountCleanup } from './account-cleanup.js'
import { AccountMailer } from './account-mailer.js'
import { AccountStore } from './account-store.js'
import { AccountController } from './account.controller.js'
import type { AuthSetup } from './auth-config.js'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { AvatarStore } from './avatar-store.js'
import { type LeakCheck, isLeakedPassword } from './leaked-passwords.js'
import { MailLimits } from './mail-limits.js'
import { type MailSender, createMailSender } from './mail-sender.js'
import { PasswordController } from './password.controller.js'
import { EVEN_MS, EVEN_MS_DEFAULT, PasswordService } from './password.service.js'
import { SessionsController } from './sessions.controller.js'
import { SignInMethodsController } from './sign-in-methods.controller.js'
import { type Auth, createAuth } from './auth.js'

const AUTH = Symbol('AUTH')
/** How mail leaves, or null without the settings for it. */
export const MAIL_SENDER = Symbol('MAIL_SENDER')
/** Asks another service about a new password. */
export const LEAK_CHECK = Symbol('LEAK_CHECK')

/** Accounts. The routes are always there; while accounts are off they answer 503. */
@Module({})
export class AuthModule {
  static forRoot(setup: AuthSetup): DynamicModule {
    const config = setup.state === 'on' ? setup.config : null
    return {
      module: AuthModule,
      controllers: [
        AccountController,
        AuthController,
        PasswordController,
        SessionsController,
        SignInMethodsController
      ],
      providers: [
        {
          provide: AUTH,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => config && createAuth(config, db)
        },
        {
          provide: MAIL_SENDER,
          useFactory: () => (config?.mail ? createMailSender(config.mail) : null)
        },
        { provide: LEAK_CHECK, useValue: isLeakedPassword },
        { provide: EVEN_MS, useValue: EVEN_MS_DEFAULT },
        {
          provide: MailLimits,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new MailLimits(db, config?.secret ?? '')
        },
        {
          provide: AccountMailer,
          inject: [MAIL_SENDER, MailLimits],
          useFactory: (send: MailSender | null, limits: MailLimits) =>
            config && send && new AccountMailer(send, limits, config.origin)
        },
        {
          provide: AvatarStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new AvatarStore(db)
        },
        {
          provide: AccountStore,
          inject: [DRIZZLE, AvatarStore, MailLimits],
          useFactory: (db: MySql2Database, avatars: AvatarStore, limits: MailLimits) =>
            new AccountStore(db, avatars, limits)
        },
        {
          provide: AccountCleanup,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new AccountCleanup(db)
        },
        {
          provide: AuthService,
          inject: [AUTH, AccountMailer, AccountStore],
          useFactory: (auth: Auth | null, mailer: AccountMailer | null, accounts: AccountStore) =>
            new AuthService(setup, auth, mailer, undefined, accounts)
        },
        {
          provide: PasswordService,
          inject: [AUTH, DRIZZLE, AccountMailer, LEAK_CHECK, EVEN_MS],
          useFactory: (
            auth: Auth | null,
            db: MySql2Database,
            mailer: AccountMailer | null,
            isLeaked: LeakCheck,
            evenMs: number
          ) => new PasswordService(setup, auth, db, mailer, isLeaked, evenMs)
        }
      ],
      exports: [AuthService, AccountCleanup]
    }
  }
}
