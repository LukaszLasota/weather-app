import { type DynamicModule, Module } from '@nestjs/common'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE } from '../db/database.module.js'
import { AccountStore } from './account-store.js'
import { AccountController } from './account.controller.js'
import type { AuthSetup } from './auth-config.js'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { AvatarStore } from './avatar-store.js'
import { SignInMethodsController } from './sign-in-methods.controller.js'
import { createAuth } from './auth.js'

/** Accounts. The routes are always there; while accounts are off they answer 503. */
@Module({})
export class AuthModule {
  static forRoot(setup: AuthSetup): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AccountController, AuthController, SignInMethodsController],
      providers: [
        {
          provide: AvatarStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new AvatarStore(db)
        },
        {
          provide: AccountStore,
          inject: [DRIZZLE, AvatarStore],
          useFactory: (db: MySql2Database, avatars: AvatarStore) => new AccountStore(db, avatars)
        },
        {
          provide: AuthService,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) =>
            new AuthService(setup, setup.state === 'on' ? createAuth(setup.config, db) : null)
        }
      ],
      exports: [AuthService]
    }
  }
}
