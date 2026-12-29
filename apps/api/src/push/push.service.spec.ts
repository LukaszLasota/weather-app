import { Logger } from '@nestjs/common'
import { afterEach, expect, it, vi } from 'vitest'
import { pushConfig, subscribed } from '../../test/push.js'
import { TooManyAttemptsError } from '../auth/attempt-limiter.js'
import { PushOffError } from './push-errors.js'
import type { PushSender } from './push-sender.js'
import type { PushSettingsStore } from './push-settings-store.js'
import type { PushStore } from './push-store.js'
import { PushService } from './push.service.js'

const setup = { state: 'on', config: pushConfig() } as const
const sent = () => Promise.resolve()
const service = (stored: object | null, send: PushSender, delayMs: number) =>
  new PushService(
    setup,
    { of: () => Promise.resolve(stored) } as unknown as PushStore,
    {} as PushSettingsStore,
    send,
    delayMs
  )

afterEach(() => vi.restoreAllMocks())

it('says before the wait that notifications are off', async () => {
  const push = service(null, sent, 60_000)
  await expect(push.sendTest('account', 'session')).rejects.toThrow(PushOffError)
})

it('keeps 10 tests waiting at most, for all accounts together', async () => {
  const send = vi.fn(sent)
  const push = service({ id: '1', lang: 'pl', target: subscribed().target }, send, 50)
  const answers = await Promise.allSettled(
    Array.from({ length: 12 }, (_, i) => push.sendTest(`account-${i}`, `session-${i}`))
  )
  const refused = answers.filter(({ status }) => status === 'rejected')
  expect(refused).toHaveLength(2)
  for (const { reason } of refused as PromiseRejectedResult[])
    expect(reason).toBeInstanceOf(TooManyAttemptsError)
  expect(send).toHaveBeenCalledTimes(10)
  // There is room again, also after one that failed.
  send.mockRejectedValueOnce(new Error('no'))
  await expect(push.sendTest('another', 'session')).rejects.toThrow('no')
  await Promise.all(Array.from({ length: 10 }, (_, i) => push.sendTest(`more-${i}`, 'session')))
})

it('logs the host of a push service it does not know, and nothing else of the address', async () => {
  const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue()
  const { target } = subscribed('https://push.example.com/secret?token=1')
  await expect(service(null, sent, 0).turnOn('account', 'session', 'pl', target)).rejects.toThrow()
  expect(warn).toHaveBeenCalledExactlyOnceWith('Unknown push service: push.example.com')
})
