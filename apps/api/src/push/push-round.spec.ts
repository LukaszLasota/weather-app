import { Logger } from '@nestjs/common'
import { describe, expect, it, vi } from 'vitest'
import { toEach } from './push-round.js'

const pause = () => new Promise((resolve) => setTimeout(resolve, 5))
const logger = () => {
  const warn = vi.fn()
  return { logger: { warn } as unknown as Logger, warn }
}

describe('a round of the devices', () => {
  it('goes to a few at once, and counts why some got nothing', async () => {
    const { logger: log, warn } = logger()
    let [now, most] = [0, 0]
    const notify = async (device: number) => {
      most = Math.max(most, ++now)
      await pause()
      now--
      return device % 2 === 0 ? ['fcm.googleapis.com HTTP 500'] : []
    }
    await toEach([1, 2, 3, 4, 5, 6, 7, 8, 9], notify, log)
    expect(most).toBe(4)
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Could not send 4 notification(s), will try again: fcm.googleapis.com HTTP 500'
    )
  })

  it('is over only when all are done, also after an error', async () => {
    const { logger: log, warn } = logger()
    const done: number[] = []
    const notify = async (device: number) => {
      if (device === 1) throw new Error('no database')
      await pause()
      done.push(device)
      return device === 2 ? ['HTTP 500'] : []
    }
    await expect(toEach([1, 2, 3, 4, 5, 6], notify, log)).rejects.toThrow('no database')
    expect(done.sort()).toEqual([2, 3, 4, 5, 6])
    expect(warn).toHaveBeenCalledOnce()
  })
})
