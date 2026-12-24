/**
 * Runs `work` in one tab at a time: what an account and this browser have in
 * common is spread over a few storage keys. Browsers without locks just run
 * it; the rules in utils/account-sync.ts hold without them too.
 */
export function locked<T>(work: () => T | Promise<T>): Promise<T> {
  const { locks } = navigator as { locks?: LockManager | null }
  const run = async () => work()
  return locks ? (locks.request('weatherhub:account', run) as Promise<T>) : run()
}
