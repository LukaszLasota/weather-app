import { ref } from 'vue'

/**
 * False until the prerendered page has hydrated, then true. Stores kept in
 * localStorage read it at that moment, so a component can wait for them
 * instead of showing "nothing saved" first. Call it after the stores it waits
 * for: hooks run in the order they were added.
 */
export function useHydrated() {
  const hydrated = ref(false)
  if (!import.meta.client) return hydrated
  const nuxtApp = tryUseNuxtApp()
  if (nuxtApp?.isHydrating) {
    nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
      hydrated.value = true
    })
  } else {
    hydrated.value = true
  }
  return hydrated
}
