import { type DynamicModule, Module } from '@nestjs/common'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE } from '../db/database.module.js'
import type { PushSetup } from './push-config.js'
import { type PushSender, createPushSender } from './push-sender.js'
import { PushSettingsStore } from './push-settings-store.js'
import { PushStore } from './push-store.js'
import { PushAddressController, PushController } from './push.controller.js'
import { PushService, TEST_DELAY_MS } from './push.service.js'

/** How a notification leaves, or null without the settings for it. */
export const PUSH_SENDER = Symbol('PUSH_SENDER')
/** How long a test waits; none in our own tests. */
export const TEST_DELAY = Symbol('TEST_DELAY')

/** Notifications. The routes are always there, like those of accounts, which `auth` has. */
@Module({})
export class PushModule {
  static forRoot(setup: PushSetup, auth: DynamicModule): DynamicModule {
    return {
      module: PushModule,
      imports: [auth],
      controllers: [PushController, PushAddressController],
      providers: [
        {
          provide: PUSH_SENDER,
          useFactory: () => (setup.state === 'on' ? createPushSender(setup.config) : null)
        },
        { provide: TEST_DELAY, useValue: TEST_DELAY_MS },
        {
          provide: PushStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new PushStore(db)
        },
        {
          provide: PushSettingsStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new PushSettingsStore(db)
        },
        {
          provide: PushService,
          inject: [PushStore, PushSettingsStore, PUSH_SENDER, TEST_DELAY],
          useFactory: (
            store: PushStore,
            settings: PushSettingsStore,
            send: PushSender | null,
            delayMs: number
          ) => new PushService(setup, store, settings, send, delayMs)
        }
      ],
      exports: [PushStore, PUSH_SENDER]
    }
  }
}
