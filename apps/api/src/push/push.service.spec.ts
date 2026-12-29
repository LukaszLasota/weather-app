import { expect, it } from 'vitest'
import { pushConfig } from '../../test/push.js'
import { PushOffError } from './push-errors.js'
import type { PushStore } from './push-store.js'
import { PushService } from './push.service.js'

it('says before the wait that notifications are off', async () => {
  const store = { of: () => Promise.resolve(null) } as unknown as PushStore
  const setup = { state: 'on', config: pushConfig() } as const
  const service = new PushService(setup, store, () => Promise.resolve(), 60_000)
  await expect(service.sendTest('account', 'session')).rejects.toThrow(PushOffError)
})
