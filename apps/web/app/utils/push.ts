import type { PushMessage, PushState } from '@weatherhub/shared'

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
  const url = typeof address === 'string' && URL.canParse(address) ? new URL(address) : null
  return url?.origin === origin ? url.href : `${origin}/`
}

export const isPushState = (value: unknown): value is PushState => {
  const { publicKey, on } = (value ?? {}) as Partial<PushState>
  return (publicKey === null || typeof publicKey === 'string') && typeof on === 'boolean'
}

/** Whether a browser subscribed with this key: messages signed with another are refused. */
export function hasKey(subscription: PushSubscription, publicKey: string): boolean {
  const key = subscription.options?.applicationServerKey
  // Not told by this browser: only our own pages subscribe here.
  if (!key) return true
  const text = btoa(String.fromCharCode(...new Uint8Array(key)))
  return text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') === publicKey
}
