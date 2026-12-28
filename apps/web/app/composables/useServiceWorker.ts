import { FORGET_ANSWERS, isKeptAnswer, isKeptFile } from '~/utils/kept'

/** So many addresses of the API at most: it answers 60 a minute. */
const MAX_ASKED_AGAIN = 30

/** When someone signed out here last, on the clock of `performance`. */
let forgottenAt = -Infinity

/** Of what the page has loaded: the files and answers to keep, none from before a sign-out. */
export function loadedToKeep(): string[] {
  const loaded = performance
    .getEntriesByType('resource')
    .map(({ name, startTime }) => ({ url: new URL(name), startTime }))
    .filter(({ url }) => url.origin === location.origin)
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
function keepWhatIsHere() {
  for (const url of loadedToKeep()) fetch(url).catch(() => {})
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
    // Not when a new one takes over from an old: that one kept what was here.
    if (!serviceWorker.controller)
      serviceWorker.addEventListener('controllerchange', keepWhatIsHere, { once: true })
    serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  })
}

/** Has the browser forget the answers kept for the time without a connection. */
export async function forgetAnswers(): Promise<void> {
  forgottenAt = performance.now()
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  registration?.active?.postMessage(FORGET_ANSWERS)
}
