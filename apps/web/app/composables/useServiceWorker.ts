import { FORGET_ANSWERS, isKeptAnswer, isKeptFile } from '~/utils/kept'

/** So many addresses of the API at most: it answers 60 a minute. */
const MAX_ASKED_AGAIN = 30
/** What was on its way when the service worker came is here by then: apiGet waits no longer. */
export const LATE_MS = 10_000

/** When someone signed out here last, on the clock of `performance`. */
let forgottenAt = -Infinity

/**
 * Of what the page asked for before `until` and has by now: the files and
 * answers to keep, none from before a sign-out.
 */
export function loadedToKeep(until = Infinity): string[] {
  const loaded = performance
    .getEntriesByType('resource')
    .map(({ name, startTime }) => ({ url: new URL(name), startTime }))
    .filter(({ url, startTime }) => url.origin === location.origin && startTime < until)
  const files = loaded.filter(({ url }) => isKeptFile(url.pathname))
  const answers = loaded
    .filter(({ url, startTime }) => isKeptAnswer(url.pathname) && startTime > forgottenAt)
    .slice(-MAX_ASKED_AGAIN)
  return [...new Set([...files, ...answers].map(({ url }) => url.href))]
}

/**
 * What the page loaded before there was a service worker is asked for again,
 * so that a first visit is enough to open the same page without a connection.
 * The browser has most of it still, so little goes to the server.
 */
export function handOver(): void {
  const now = performance.now()
  const handed = new Set<string>()
  const pass = () => {
    for (const url of loadedToKeep(now)) {
      if (handed.has(url)) continue
      handed.add(url)
      // Read to its end: the browser would go on holding the request open.
      fetch(url)
        .then((answer) => answer.arrayBuffer())
        .catch(() => {})
    }
  }
  pass()
  setTimeout(pass, LATE_MS)
}

/**
 * Lets the site open without a connection from the next visit on (sw.js, from
 * service-worker/sw.ts). Once the page is ready: the files it keeps must not
 * hold up what the visitor came for. Without it the site works as before, so
 * a browser that refuses (a private window, blocked storage) is no error.
 */
export function useServiceWorker(): void {
  onNuxtReady(() => {
    if (import.meta.dev || !('serviceWorker' in navigator)) return
    const { serviceWorker } = navigator
    // Not when a new one takes over from an old, which has kept what it saw.
    if (!serviceWorker.controller)
      serviceWorker.addEventListener('controllerchange', handOver, { once: true })
    serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  })
}

/** Has the browser forget the answers kept for the time without a connection. */
export async function forgetAnswers(): Promise<void> {
  forgottenAt = performance.now()
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  // At once where that can be: the tab may be closed next.
  if (serviceWorker.controller) return serviceWorker.controller.postMessage(FORGET_ANSWERS)
  const registration = await serviceWorker.getRegistration().catch(() => undefined)
  registration?.active?.postMessage(FORGET_ANSWERS)
}
