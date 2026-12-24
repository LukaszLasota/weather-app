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
export const usePersistedRef = <T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T
): Ref<T> => usePersisted(key, fallback, isValid).state

/**
 * The same with `reread`, for a change built on the current value: another
 * tab may have written since the last `storage` event came.
 */
export function usePersisted<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T
): { state: Ref<T>; reread: () => void } {
  const state = ref(structuredClone(fallback)) as Ref<T>
  if (!import.meta.client) return { state, reread: () => {} }

  let applying = false
  /** What the storage held when it was last read or written; undefined before that. */
  let seen: string | null | undefined
  /** Whether the storage has the current value: not when it is full or blocked. */
  let kept = true
  const apply = (raw: string | null) => {
    if (raw === seen) return
    seen = raw
    kept = true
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
      const raw = JSON.stringify(value)
      try {
        localStorage.setItem(key, raw)
        seen = raw
        kept = true
      } catch {
        // Full or blocked storage: the value lives for this page only.
        kept = false
      }
    },
    { deep: true, flush: 'sync' }
  )

  const onStorage = (event: StorageEvent) => {
    // key null: another tab cleared all storage. Not the event's own value: a
    // late event would bring back what this tab has already read past.
    if (event.key === key || event.key === null) read()
  }
  const reread = () => {
    if (kept) read()
  }
  // A page kept for "back" is frozen and gets no storage events.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) reread()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', onPageShow)
  if (getCurrentScope())
    onScopeDispose(() => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
    })

  const nuxtApp = tryUseNuxtApp()
  if (nuxtApp?.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', read)
  else read()

  return { state, reread }
}
