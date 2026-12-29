import type { PushTarget } from '@weatherhub/shared'
import { readonly, shallowRef } from 'vue'
import { ApiFailure, type ApiFailureKind, apiSend } from '~/utils/api'
import { insist, subscriptionKey } from '~/utils/push'

/** Worth another try; what was refused is refused again. */
const PASSING: readonly ApiFailureKind[] = ['network', 'unavailable', 'rate_limited']

const resumed = shallowRef(0)
/** Grows each time the API has been told what this browser is subscribed to. */
export const usePushResumed = () => readonly(resumed)

/**
 * Tells the API what this browser is still subscribed to, when someone is
 * back: their notifications go on, those of someone else in this browser do
 * not. Turns nothing on. When it fails three times it waits for the next visit.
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
    const told = await insist(async () => {
      try {
        await apiSend('POST', '/api/account/push/resume', { body })
        return true
      } catch (error) {
        if (error instanceof ApiFailure && PASSING.includes(error.kind)) return false
        throw error
      }
    })
    if (told) resumed.value++
  } catch {
    // The next visit tries again.
  }
}
