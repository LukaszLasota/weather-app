import type { PushTarget } from '@weatherhub/shared'
import { readonly, shallowRef } from 'vue'
import { apiSend } from '~/utils/api'
import { subscriptionKey } from '~/utils/push'

const resumed = shallowRef(0)
/** Grows each time the API has been told what this browser is subscribed to. */
export const usePushResumed = () => readonly(resumed)

/**
 * Tells the API what this browser is still subscribed to, when someone is
 * back: their notifications go on, those of someone else in this browser do
 * not. Turns nothing on, and a failure only means that it waits for the next
 * visit.
 */
export async function resumePush(accountId: string): Promise<void> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return
  if (Notification.permission !== 'granted') return
  try {
    const worker = await navigator.serviceWorker.getRegistration()
    const subscription = await worker?.pushManager.getSubscription()
    const publicKey = subscription && subscriptionKey(subscription)
    if (!publicKey) return
    const body = { accountId, publicKey, target: subscription.toJSON() as PushTarget }
    await apiSend('POST', '/api/account/push/resume', { body })
    resumed.value++
  } catch {
    // The next visit tries again.
  }
}
