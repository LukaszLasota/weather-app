/// <reference lib="webworker" />
// The service worker: it lets the site open without a connection. While there
// is one, pages and data come from the server, as without it, so a deploy
// shows up at once and going back to a release without this file breaks nothing.
import type { WorkboxPlugin } from '@vite-pwa/workbox-swkit'
import { clientsClaim } from '@vite-pwa/workbox-swkit/core'
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration'
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute
} from '@vite-pwa/workbox-swkit/precaching'
import { NavigationRoute, registerRoute } from '@vite-pwa/workbox-swkit/routing'
import { CacheFirst, NetworkFirst } from '@vite-pwa/workbox-swkit/strategies'
import {
  ANSWERS_CACHE,
  FORGET_ANSWERS,
  KEPT_AT,
  isKeptAnswer,
  isKeptFile,
  isWorthKeeping
} from '../app/utils/kept'
import { insist, movedAddress, ownPage, pushToShow } from '../app/utils/push'

declare const self: ServiceWorkerGlobalScope

/** How long a page may keep a visitor waiting before the copy opens instead. */
const PAGE_WAIT_MS = 5_000
/** The same for an answer of the API: less than the page itself waits (utils/api.ts). */
const ANSWER_WAIT_S = 8
/** No answer is of use for longer: a forecast is shown for two days at most. */
const ANSWER_HOLDS_MS = 48 * 3_600_000
/** About 2 MB: seven answers for each of twenty places. */
const MAX_ANSWERS = 140

const later = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms))

/** From the server; the copy of `file` when there is no answer, or none in time. */
async function serverFirst(request: Request, file: string): Promise<Response> {
  const answer = fetch(request)
  const first = await Promise.race([answer.catch(() => undefined), later(PAGE_WAIT_MS)])
  return first ?? (await matchPrecache(file)) ?? answer
}

/** Grows with each sign-out: an answer asked for before it is not kept after it. */
let turn = 0

function holds(answer: Response | undefined): answer is Response {
  const age = Date.now() - Number(answer?.headers.get(KEPT_AT) ?? NaN)
  return age >= 0 && age < ANSWER_HOLDS_MS
}

/** Lets go of the oldest answers: those over the limit and those of no use. */
async function tidy(): Promise<void> {
  const cache = await caches.open(ANSWERS_CACHE)
  // The oldest first: an answer kept again goes to the end.
  const requests = await cache.keys()
  for (const [i, request] of requests.entries()) {
    if (i >= requests.length - MAX_ANSWERS && holds(await cache.match(request))) return
    await cache.delete(request)
  }
}

/** The answers of a release that had them in another shape. */
async function dropOldAnswers(): Promise<void> {
  for (const name of await caches.keys())
    if (name.startsWith('answers') && name !== ANSWERS_CACHE) await caches.delete(name)
}

const answers: WorkboxPlugin = {
  handlerWillStart: async ({ state }) => {
    state!.turn = turn
  },
  // With the time on it, which also tells the page that it is not from the API.
  cacheWillUpdate: async ({ response, state }) => {
    if (state!.turn !== turn || !isWorthKeeping(response)) return null
    const headers = new Headers(response.headers)
    headers.set(KEPT_AT, String(Date.now()))
    return new Response(response.body, { headers })
  },
  cacheDidUpdate: async ({ state }) => {
    if (state!.turn === turn) await tidy()
    else await caches.delete(ANSWERS_CACHE)
  },
  // As a failure, so a page that knows nothing of copies, of an older release
  // say, does not take it for news.
  cachedResponseWillBeUsed: async ({ cachedResponse }) =>
    holds(cachedResponse)
      ? new Response(cachedResponse.body, { status: 504, headers: cachedResponse.headers })
      : null
}

void self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
self.addEventListener('activate', (event) => event.waitUntil(dropOldAnswers()))
// Someone has signed out: the answers tell which places were theirs.
self.addEventListener('message', (event) => {
  if (event.data !== FORGET_ANSWERS) return
  turn++
  event.waitUntil(caches.delete(ANSWERS_CACHE))
})

/** The page a notification is about: the one that is open already, or a new one. */
async function openPage(url: string): Promise<void> {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const open = pages.find((page) => page.url === url)
  if (open) await open.focus()
  else await self.clients.openWindow(url)
}

self.addEventListener('push', (event) => {
  const { title, options } = pushToShow(event.data, self.location.origin)
  event.waitUntil(self.registration.showNotification(title, options))
})
self.addEventListener('notificationclick', (event) => {
  const { data } = event.notification as Notification & { data: { url?: unknown } | null }
  event.notification.close()
  event.waitUntil(openPage(ownPage(data?.url, self.location.origin)))
})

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
  ({ sameOrigin, url }) => sameOrigin && isKeptFile(url.pathname),
  new CacheFirst({ cacheName: 'assets', plugins: [new ExpirationPlugin({ maxEntries: 20 })] })
)
registerRoute(
  ({ sameOrigin, url }) => sameOrigin && isKeptAnswer(url.pathname),
  new NetworkFirst({
    cacheName: ANSWERS_CACHE,
    matchOptions: { ignoreVary: true },
    networkTimeoutSeconds: ANSWER_WAIT_S,
    plugins: [answers]
  })
)

/** The browser has changed its address by itself; nobody may be signed in here any more. */
async function moveAddress(event: PushSubscriptionChangeEvent): Promise<void> {
  const { pushManager } = self.registration
  const moved = await movedAddress(event, (options) => pushManager.subscribe(options))
  if (!moved) return
  const request = {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(moved)
  }
  await insist(async () => {
    const answer = await fetch('/api/push/address', request).catch(() => null)
    return answer !== null && answer.status < 500 && answer.status !== 429
  })
}

self.addEventListener('pushsubscriptionchange', (event) => event.waitUntil(moveAddress(event)))
