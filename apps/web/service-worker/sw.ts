/// <reference lib="webworker" />
// The service worker: it lets the site open without a connection. While there
// is one, pages come from the server, as without it, so a deploy shows up at
// once and going back to a release without this file breaks nothing.
import { clientsClaim } from '@vite-pwa/workbox-swkit/core'
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration'
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute
} from '@vite-pwa/workbox-swkit/precaching'
import { NavigationRoute, registerRoute } from '@vite-pwa/workbox-swkit/routing'
import { CacheFirst } from '@vite-pwa/workbox-swkit/strategies'

declare const self: ServiceWorkerGlobalScope

/** How long a page may keep a visitor waiting before the copy opens instead. */
const PAGE_WAIT_MS = 5_000

const later = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms))

/** From the server; the copy of `file` when there is no answer, or none in time. */
async function serverFirst(request: Request, file: string): Promise<Response> {
  const answer = fetch(request)
  const first = await Promise.race([answer.catch(() => undefined), later(PAGE_WAIT_MS)])
  return first ?? (await matchPrecache(file)) ?? answer
}

void self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()

// Any address opens in the app shell. The API answers for itself (signing in
// is a page of it, too), and Storybook is a site of its own.
registerRoute(
  new NavigationRoute(
    ({ request, url }) => serverFirst(request, url.pathname === '/' ? '/index.html' : '/200.html'),
    { denylist: [/^\/api(?:[/?]|$)/, /^\/storybook(?:[/?]|$)/] }
  )
)
precacheAndRoute(self.__WB_MANIFEST)
// The rest of the build (charts, the map): kept once a page has used it.
registerRoute(
  ({ sameOrigin, url }) =>
    sameOrigin && url.pathname.startsWith('/_nuxt/') && !url.pathname.endsWith('.json'),
  new CacheFirst({ cacheName: 'assets', plugins: [new ExpirationPlugin({ maxEntries: 20 })] })
)
