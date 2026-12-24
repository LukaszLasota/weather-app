/** A tab put to sleep while it holds the lock (iOS does that) must not stop the others for good. */
const MAX_WAIT = 10_000

/**
 * Runs `work` in one tab at a time: what an account and this browser have in
 * common is spread over a few storage keys. Without locks, or when the other
 * tab does not let go, it just runs: `work` checks for itself whose list the
 * browser holds. Never call it inside `work`.
 */
export async function locked<T>(work: () => T | Promise<T>): Promise<T> {
  const { locks } = navigator as { locks?: LockManager | null }
  if (!locks) return work()
  const waiting = new AbortController()
  const timer = setTimeout(() => waiting.abort(), MAX_WAIT)
  let started = false
  try {
    return (await locks.request('weatherhub:account', { signal: waiting.signal }, async () => {
      started = true
      clearTimeout(timer)
      return work()
    })) as T
  } catch (error) {
    if (started) throw error
    return work()
  } finally {
    clearTimeout(timer)
  }
}
