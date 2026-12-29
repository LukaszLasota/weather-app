import type { PushMessage, PushSettings, PushState } from '@weatherhub/shared'

// What the pages and the service worker (service-worker/sw.ts) know of
// notifications; nothing here may import more than types.

export interface ShownPush {
  title: string
  options: NotificationOptions & { data: { url: string } }
}

/**
 * What to show for a message. There is always something: a browser takes the
 * permission away from a site that gets a message and shows nothing.
 */
export function pushToShow(data: { json: () => unknown } | null, origin: string): ShownPush {
  let sent: Partial<PushMessage['notification']> = {}
  try {
    sent = (data?.json() as Partial<PushMessage> | null)?.notification ?? {}
  } catch {
    // Not from this release, or cut short.
  }
  return {
    title: sent.title || 'WeatherHub',
    options: {
      body: sent.body ?? '',
      lang: sent.lang ?? '',
      icon: '/icons/icon-192.png',
      data: { url: ownPage(sent.navigate, origin) }
    }
  }
}

/** A tap opens a page of this site, or its start page. */
export function ownPage(address: unknown, origin: string): string {
  try {
    // Not `URL.canParse`: Safari has it since 17, notifications since 16.4.
    const url = new URL(String(address))
    if (url.origin === origin) return url.href
  } catch {
    // Not an address.
  }
  return `${origin}/`
}

export const isPushState = (value: unknown): value is PushState => {
  const { publicKey, on, elsewhere, settings } = (value ?? {}) as Partial<PushState>
  return (
    (publicKey === null || typeof publicKey === 'string') &&
    typeof on === 'boolean' &&
    typeof elsewhere === 'boolean' &&
    (settings === null || isPushSettings(settings))
  )
}
export const isPushSettings = (value: unknown): value is PushSettings => {
  const { places, warnings, weather } = (value ?? {}) as Partial<PushSettings>
  return (
    Array.isArray(places) &&
    places.every((id) => typeof id === 'number') &&
    (warnings === null || typeof warnings === 'number') &&
    Array.isArray(weather)
  )
}

/** The key a browser subscribed with, as the API writes it; null when the browser does not tell. */
export function subscriptionKey(subscription: PushSubscription): string | null {
  const key = subscription.options?.applicationServerKey
  if (!key) return null
  const text = btoa(String.fromCharCode(...new Uint8Array(key)))
  return text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Whether a browser subscribed with this key: messages signed with another are refused. */
export function hasKey(subscription: PushSubscription, publicKey: string): boolean {
  const key = subscriptionKey(subscription)
  // Not told by this browser: only our own pages subscribe here.
  return key === null || key === publicKey
}

const PAUSES_MS = [3_000, 15_000]
/** Up to three times: what only this browser knows must not get lost on a bad connection. */
export async function insist(attempt: () => Promise<boolean>): Promise<boolean> {
  for (const pause of PAUSES_MS) {
    if (await attempt()) return true
    await new Promise((resolve) => setTimeout(resolve, pause))
  }
  return attempt()
}

/**
 * What to tell the API when a browser has changed its address by itself: null
 * when there is nothing to tell. Some browsers only say that the old one is
 * gone, and have to be asked for another. Without the old one (Firefox before
 * 137) we cannot tell which device it is: a visit puts it right while that
 * person is still signed in (usePushResume), else notifications end there.
 */
export async function movedAddress(
  { oldSubscription: before, newSubscription: now }: ChangedSubscription,
  subscribe: (options: PushSubscriptionOptions) => Promise<PushSubscription>
): Promise<{ before: string; target: PushSubscriptionJSON } | null> {
  if (!before) return null
  const { endpoint } = before
  const after = now ?? (await subscribe(before.options))
  return after.endpoint === endpoint ? null : { before: endpoint, target: after.toJSON() }
}
interface ChangedSubscription {
  oldSubscription?: PushSubscription | null
  newSubscription?: PushSubscription | null
}
