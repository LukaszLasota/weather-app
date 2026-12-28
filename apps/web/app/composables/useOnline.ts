import { onMounted, onScopeDispose, ref } from 'vue'

/**
 * Whether the browser has a network at all; true until the page has hydrated.
 * With one, our server may still be out of reach: only a request can tell.
 */
export function useOnline() {
  const online = ref(true)
  const look = () => (online.value = navigator.onLine)
  onMounted(() => {
    look()
    window.addEventListener('online', look)
    window.addEventListener('offline', look)
  })
  onScopeDispose(() => {
    if (!import.meta.client) return
    window.removeEventListener('online', look)
    window.removeEventListener('offline', look)
  })
  return online
}

/** A browser says that there is a network a moment before anything can be reached through it. */
export const BACK_ONLINE_MS = [0, 3_000, 15_000]
/**
 * With a network: our server was slow, or out of reach for a moment. Only
 * twice, as a list of twenty places asks for all of them at once, and the API
 * answers 60 requests a minute.
 */
export const AFTER_COPY_MS = [5_000, 61_000]

/**
 * Calls `again` when the network comes back, and twice more soon after: it
 * should ask for what is still missing, if anything is. `soon` has it called
 * after a copy came although there is a network, once until `reset`, which
 * is for a new answer and for a new thing to ask about. While it is going to
 * be called anyway, `soon` changes nothing: the first try after the network
 * comes back often brings a copy again, and must not put off the next one.
 */
export function useAskAgain(again: () => void) {
  let timers: ReturnType<typeof setTimeout>[] = []
  let afterCopy = AFTER_COPY_MS
  /** How many calls are still to come. */
  let ahead = 0
  let spent = false
  const stop = () => {
    timers.forEach(clearTimeout)
    ahead = 0
  }
  const start = (waits: number[]) => {
    stop()
    ahead = waits.length
    timers = waits.map((ms) =>
      setTimeout(() => {
        ahead--
        again()
      }, ms)
    )
  }
  function reset() {
    stop()
    spent = false
    afterCopy = AFTER_COPY_MS
  }
  function soon() {
    if (spent || ahead > 0 || !navigator.onLine) return
    spent = true
    start(afterCopy)
  }
  function back() {
    spent = false
    // These are tries enough for one minute.
    afterCopy = AFTER_COPY_MS.slice(-1)
    start(BACK_ONLINE_MS)
  }
  if (import.meta.client) {
    window.addEventListener('online', back)
    window.addEventListener('offline', stop)
    onScopeDispose(() => {
      stop()
      window.removeEventListener('online', back)
      window.removeEventListener('offline', stop)
    })
  }
  return { soon, reset }
}
