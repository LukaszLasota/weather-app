import {
  type Language,
  type PushSettings,
  type PushState,
  firstPushSettings
} from '@weatherhub/shared'
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useAccountStore } from '~/stores/account'
import { usePlacesStore } from '~/stores/places'
import { ApiFailure, apiSend } from '~/utils/api'
import { hasKey, isPushState } from '~/utils/push'

/** A private window may never get a service worker. */
const WORKER_WAIT_MS = 10_000
/** The API waits 10 s before a test goes, and gives the push service as long to take it. */
const TEST_TIMEOUT_MS = 30_000

/** `install`: only in the app on the Home Screen (iOS and iPadOS). */
export type PushSupport = 'yes' | 'install' | 'no'
export type PushAction = 'turnOn' | 'turnOff' | 'test'
/** How the last action went, when it did not fail. */
export type PushOutcome = 'on' | 'off' | 'dismissed' | 'sent' | 'unsure'

/** Notifications on this device: whether it gets them, turning them on and off, a test. */
export function usePush(accountId: string) {
  const store = useAccountStore()
  const places = usePlacesStore()
  const read = useAccountRead('/api/account/push', isPushState)
  const { data, failure: loadFailure } = read

  const support = ref<PushSupport>()
  const permission = ref<NotificationPermission>('default')
  /** What this browser has subscribed to; undefined until it was asked. */
  const subscription = shallowRef<PushSubscription | null>()

  /** Null until both the API and the browser have answered. Both must agree. */
  const on = computed(() => {
    if (!data.value || subscription.value === undefined) return null
    const { on: known, publicKey } = data.value
    if (!known || !publicKey || permission.value !== 'granted') return false
    return subscription.value !== null && hasKey(subscription.value, publicKey)
  })
  const offered = computed(() => data.value?.publicKey !== null)
  /** Whether another device of the account gets them. */
  const elsewhere = computed(() => data.value?.elsewhere === true)
  /** What they are about; null until they are first turned on or chosen. */
  const settings = computed(() => data.value?.settings ?? null)
  /** Grows with each change made here. */
  let changes = 0
  function set(change: Partial<PushState>) {
    changes++
    read.outdate()
    if (data.value) data.value = { ...data.value, ...change }
  }
  const setSettings = (settings: PushSettings) => set({ settings })

  /** What another device may have changed; once more when something changes here meanwhile. */
  async function load() {
    let before: number
    do {
      before = changes
      await read.load()
    } while (changes !== before)
  }

  async function look() {
    if (support.value !== 'yes') return
    permission.value = Notification.permission
    const worker = await navigator.serviceWorker.getRegistration().catch(() => undefined)
    subscription.value = (await worker?.pushManager.getSubscription().catch(() => null)) ?? null
  }
  // They may have just come back to this device.
  watch(usePushResumed(), () => void load())
  /** Someone may come back from the settings of the browser, or from another device. */
  const onShown = () => {
    if (document.visibilityState !== 'visible') return
    void look()
    void load()
  }
  onMounted(() => {
    support.value = supported()
    void look()
    document.addEventListener('visibilitychange', onShown)
  })
  onScopeDispose(() => {
    if (import.meta.client) document.removeEventListener('visibilitychange', onShown)
  })

  const busy = ref<PushAction | null>(null)
  const outcome = ref<PushOutcome | null>(null)
  const failure = shallowRef<{ action: PushAction; why: ApiFailure } | null>(null)

  async function run(action: PushAction, steps: () => Promise<PushOutcome>) {
    if (busy.value) return
    busy.value = action
    outcome.value = null
    failure.value = null
    try {
      outcome.value = await steps()
    } catch (error) {
      failure.value = { action, why: store.explain(error) }
      // They ended without us: the page must not go on saying that they are on.
      if (failure.value.why.code === 'push_off') await load()
    } finally {
      busy.value = null
    }
  }

  /** From a click only: browsers ask for the permission after nothing else. */
  const turnOn = (lang: Language) =>
    run('turnOn', async () => {
      const publicKey = data.value?.publicKey
      if (!publicKey) throw new ApiFailure('unknown')
      permission.value = await Notification.requestPermission()
      if (permission.value !== 'granted') return 'dismissed'
      const made = await subscribe(publicKey)
      try {
        const body = { accountId, lang, target: made.toJSON() }
        await apiSend('PUT', '/api/account/push', { body })
      } catch (error) {
        // Left there, it would later pass for an address that the API knows.
        subscription.value = null
        await made.unsubscribe().catch(() => false)
        throw error
      }
      subscription.value = made
      const known = settings.value
      // With the settings that the API has just written down.
      set({ on: true, settings: known ?? firstPushSettings(places.places) })
      // Unless another device has chosen others meanwhile.
      if (!known) void load()
      return 'on'
    })

  const turnOff = () =>
    run('turnOff', async () => {
      await apiSend('POST', '/api/account/push/off', { body: { accountId } })
      set({ on: false })
      // No one sends to it any more, so it does not matter if this fails.
      await subscription.value?.unsubscribe().catch(() => false)
      subscription.value = null
      return 'off'
    })

  const test = () =>
    run('test', async () => {
      try {
        // Closing the app at once must not stop the request on its way out.
        const options = { body: { accountId }, timeoutMs: TEST_TIMEOUT_MS, keepalive: true }
        await apiSend('POST', '/api/account/push/test', options)
        return 'sent'
      } catch (error) {
        // Closing the app ends the request, and the test goes out all the same.
        if (error instanceof ApiFailure && error.kind === 'network') return 'unsure'
        throw error
      }
    })

  return {
    support,
    permission,
    offered,
    on,
    elsewhere,
    settings,
    setSettings,
    loadFailure,
    load,
    busy,
    outcome,
    failure,
    turnOn,
    turnOff,
    test
  }
}

function supported(): PushSupport {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)
    return 'yes'
  // Safari on a Mac has them, so it never gets here.
  return navigator.standalone === false && navigator.maxTouchPoints > 0 ? 'install' : 'no'
}

/** A new address each time: one from before may be dead, and only a message would show it. */
async function subscribe(publicKey: string): Promise<PushSubscription> {
  try {
    const worker = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('No service worker')), WORKER_WAIT_MS)
      )
    ])
    await (await worker.pushManager.getSubscription())?.unsubscribe()
    return await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey
    })
  } catch (error) {
    throw new ApiFailure('unknown', null, { code: 'push_refused', cause: error })
  }
}
