import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import type { InstallOffer } from '~/utils/install'

/**
 * How this browser puts the site among the apps: `ask`, it does so itself
 * once asked; `byHand`, only the visitor can, from a menu (iOS and iPadOS);
 * null, not at all, or it is there already.
 */
export type InstallWay = 'ask' | 'byHand' | null

export function useInstall() {
  const offer = shallowRef<InstallOffer>()
  const byHand = shallowRef(false)
  const way = computed<InstallWay>(() => (offer.value ? 'ask' : byHand.value ? 'byHand' : null))

  // INSTALL_SCRIPT listens as well, and first.
  const take = () => (offer.value = window.installOffer)
  function drop() {
    window.installOffer = undefined
    take()
  }

  /** Lets the browser ask. An offer is good for one question; after a refusal it may make another. */
  async function ask() {
    const asked = offer.value
    if (!asked) return
    try {
      await asked.prompt()
      await asked.userChoice
    } catch {
      // It would not ask: no use in keeping the button.
    }
    if (window.installOffer === asked) drop()
  }

  onMounted(() => {
    take()
    // Safari on a Mac says so too, but has other menus than these steps name.
    byHand.value = navigator.standalone === false && navigator.maxTouchPoints > 0
    window.addEventListener('beforeinstallprompt', take)
    window.addEventListener('appinstalled', drop)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('beforeinstallprompt', take)
    window.removeEventListener('appinstalled', drop)
  })

  return { way, ask }
}
