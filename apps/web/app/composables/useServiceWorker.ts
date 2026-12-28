import { FORGET_ANSWERS, isKeptAnswer, isKeptFile } from '~/utils/kept'

/** So many addresses of the API at most: it answers 60 a minute. */
const MAX_ASKED_AGAIN = 30

/**
 * What the page loaded before the service worker could see it is asked for
 * again, so that a first visit is enough to open the same page without a
 * connection. The browser has most of it still, so little goes to the server.
 */
function keepWhatIsHere() {
  const here = new Set(performance.getEntriesByType('resource').map(({ name }) => name))
  const urls = [...here]
    .map((name) => new URL(name))
    .filter((url) => url.origin === location.origin)
  const answers = urls.filter((url) => isKeptAnswer(url.pathname)).slice(-MAX_ASKED_AGAIN)
  for (const url of [...urls.filter((url) => isKeptFile(url.pathname)), ...answers])
    fetch(url).catch(() => {})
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
    navigator.serviceWorker.addEventListener('controllerchange', keepWhatIsHere)
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  })
}

/** Has the browser forget the answers kept for the time without a connection. */
export async function forgetAnswers(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  registration?.active?.postMessage(FORGET_ANSWERS)
}
