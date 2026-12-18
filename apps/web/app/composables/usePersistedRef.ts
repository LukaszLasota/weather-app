import { getCurrentScope, onScopeDispose, ref, watch, type Ref } from 'vue'

/**
 * A ref kept in localStorage under `key`. Only the browser reads it; a value
 * of another shape, unreadable storage or broken JSON gives `fallback`.
 * Writes that fail (full or blocked storage) are dropped. Other tabs' changes
 * arrive through the `storage` event.
 *
 * While the page hydrates, the stored value is read only once hydration ends,
 * so the prerendered HTML (built with `fallback`) and the first client render
 * agree.
 */
export function usePersistedRef<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T
): Ref<T> {
  const state = ref(structuredClone(fallback)) as Ref<T>
  if (!import.meta.client) return state

  let applying = false
  const apply = (raw: string | null) => {
    let next = structuredClone(fallback)
    try {
      const parsed: unknown = raw === null ? null : JSON.parse(raw)
      if (isValid(parsed)) next = parsed
    } catch {
      // Broken JSON: the fallback.
    }
    applying = true
    state.value = next
    applying = false
  }
  const read = () => {
    try {
      apply(localStorage.getItem(key))
    } catch {
      // Storage blocked (private mode, policy): keep the fallback.
    }
  }

  watch(
    state,
    (value) => {
      if (applying) return
      try {
        localStorage.setItem(key, JSON.stringify(value))
      } catch {
        // Full or blocked storage: the value lives for this page only.
      }
    },
    { deep: true, flush: 'sync' }
  )

  const onStorage = (event: StorageEvent) => {
    // key null: another tab cleared all storage.
    if (event.key === key || event.key === null) apply(event.newValue)
  }
  window.addEventListener('storage', onStorage)
  if (getCurrentScope()) onScopeDispose(() => window.removeEventListener('storage', onStorage))

  const nuxtApp = tryUseNuxtApp()
  if (nuxtApp?.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', read)
  else read()

  return state
}
