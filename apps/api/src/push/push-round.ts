import type { Logger } from '@nestjs/common'
import type { PushMessage } from '@weatherhub/shared'
import { PushFailedError, PushGoneError } from './push-errors.js'
import type { PushOptions, PushSender } from './push-sender.js'
import type { PushStore, StoredTarget } from './push-store.js'

/** Devices written to at the same time: each may take a push service 10 seconds. */
const AT_ONCE = 4

/**
 * Goes through the devices, a few at once. `notify` gives why messages to one
 * did not go out, in words for the log, which gets a line for each reason. An
 * error stops only one of the workers, and is passed on when all are done: the
 * next round must not start beside this one.
 */
export async function toEach<T>(
  devices: readonly T[],
  notify: (device: T) => Promise<string[]>,
  logger: Logger
): Promise<void> {
  const failures = new Map<string, number>()
  // One list for all the workers: each takes the next device from it.
  const waiting = devices.values()
  const work = async () => {
    for (const device of waiting)
      for (const why of await notify(device)) failures.set(why, (failures.get(why) ?? 0) + 1)
  }
  const workers = await Promise.allSettled(Array.from({ length: AT_ONCE }, work))
  for (const [why, count] of failures)
    logger.warn(`Could not send ${count} notification(s), will try again: ${why}`)
  const broken = workers.find((one) => one.status === 'rejected')
  if (broken) throw broken.reason
}

/** Sends a message to a device, and lets go of an address that is gone. */
export async function deliver(
  send: PushSender,
  store: Pick<PushStore, 'drop'>,
  device: StoredTarget,
  message: PushMessage,
  options: PushOptions
): Promise<'sent' | 'gone' | { failed: string }> {
  try {
    await send(device.target, message, options)
    return 'sent'
  } catch (error) {
    if (error instanceof PushGoneError) {
      await store.drop(device)
      return 'gone'
    }
    if (error instanceof PushFailedError) return { failed: `${error.service} ${error.why}` }
    throw error
  }
}
