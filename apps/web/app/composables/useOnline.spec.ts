// @vitest-environment happy-dom
import { effectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AFTER_COPY_MS, BACK_ONLINE_MS, useAskAgain } from './useOnline'

const times: number[] = []
let started = 0
let stop = () => {}

/** Whoever uses it, with a note of when it was asked to ask again. */
function start(onAgain: (askAgain: ReturnType<typeof useAskAgain>) => void = () => {}) {
  const scope = effectScope()
  const askAgain = scope.run(() =>
    useAskAgain(() => {
      times.push(Date.now() - started)
      onAgain(askAgain)
    })
  )!
  stop = () => scope.stop()
  return askAgain
}
const backOnline = () => window.dispatchEvent(new Event('online'))

beforeEach(() => {
  vi.useFakeTimers()
  times.length = 0
  started = Date.now()
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

describe('asking again', () => {
  it('goes on with its waves when the first finds no network yet', async () => {
    // The browser says "online" before anything can be reached: a copy again.
    start((askAgain) => times.length === 1 && askAgain.soon())
    backOnline()
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS.at(-1)!)
    expect(times).toEqual(BACK_ONLINE_MS)
  })

  it('asks once more, a minute later, when the last wave brings a copy too', async () => {
    start((askAgain) => askAgain.soon())
    backOnline()
    const last = BACK_ONLINE_MS.at(-1)!
    await vi.advanceTimersByTimeAsync(last + 200_000)
    expect(times).toEqual([...BACK_ONLINE_MS, last + AFTER_COPY_MS.at(-1)!])
  })

  it('asks no more once there is a new answer', async () => {
    start((askAgain) => askAgain.reset())
    backOnline()
    await vi.advanceTimersByTimeAsync(200_000)
    expect(times).toEqual([0])
  })

  it('asks twice after a copy that came although there is a network, and no more', async () => {
    start((askAgain) => askAgain.soon()).soon()
    await vi.advanceTimersByTimeAsync(200_000)
    expect(times).toEqual(AFTER_COPY_MS)
  })
})
