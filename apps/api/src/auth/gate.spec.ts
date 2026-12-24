import { describe, expect, it } from 'vitest'
import { Gate } from './gate.js'

/** Jobs that end when told to, and how many of them ran at the same time. */
function jobs() {
  const ends: ((error?: Error) => void)[] = []
  let running = 0
  let most = 0
  const job = async () => {
    most = Math.max(most, ++running)
    try {
      await new Promise<void>((resolve, reject) =>
        ends.push((error) => (error ? reject(error) : resolve()))
      )
    } finally {
      running--
    }
  }
  return { job, ends, most: () => most }
}
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('Gate', () => {
  it('runs so many at once and the rest in turn, also after one that failed', async () => {
    const { job, ends, most } = jobs()
    const gate = new Gate(2, 10)
    const all = Promise.allSettled(Array.from({ length: 5 }, () => gate.run(job)))
    for (let i = 0; i < 5; i++) {
      await settle()
      expect(ends.length).toBe(Math.min(i + 2, 5))
      ends[i]!(i === 1 ? new Error('Broken') : undefined)
    }
    expect((await all).map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled',
      'fulfilled'
    ])
    expect(most()).toBe(2)
    // The places are free again.
    const next = gate.run(() => Promise.resolve('done'))
    await expect(next).resolves.toBe('done')
  })

  it('refuses when too many wait, and takes the next once there is room', async () => {
    const { job, ends } = jobs()
    const gate = new Gate(1, 1)
    const first = gate.run(job)
    const second = gate.run(job)
    await expect(gate.run(job)).rejects.toMatchObject({ code: 'busy' })
    ends[0]!()
    await first
    const third = gate.run(job)
    await settle()
    ends[1]!()
    await second
    await settle()
    ends[2]!()
    await third
  })
})
