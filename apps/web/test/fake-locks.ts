import { afterEach, beforeEach } from 'vitest'

type Work = () => unknown

/** `navigator.locks` as browsers have it, which happy-dom has not: one at a time, in order. */
function fakeLocks() {
  let last: Promise<unknown> = Promise.resolve()
  const request = (_name: string, { signal }: { signal: AbortSignal }, work: Work) => {
    let gaveUp = false
    const refused = new Promise((_, reject) =>
      signal.addEventListener('abort', () => {
        gaveUp = true
        reject(signal.reason)
      })
    )
    const turn = last.then(() => (gaveUp ? undefined : work()))
    last = turn.catch(() => undefined)
    return Promise.race([turn, refused])
  }
  return { request }
}

/** Every test of the file runs with locks of its own. */
export function withLocks() {
  beforeEach(() =>
    Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLocks() })
  )
  afterEach(() => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: null })
  })
}
