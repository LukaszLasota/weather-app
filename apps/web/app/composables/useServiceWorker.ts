/**
 * Lets the site open without a connection from the next visit on (sw.js, from
 * service-worker/sw.ts). Once the page is ready: the files it keeps must not
 * hold up what the visitor came for. Without it the site works as before, so
 * a browser that refuses (a private window, blocked storage) is no error.
 */
export function useServiceWorker(): void {
  onNuxtReady(() => {
    if (import.meta.dev || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  })
}
