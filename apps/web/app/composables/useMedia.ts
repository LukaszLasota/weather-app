import { onScopeDispose, ref } from 'vue'

/**
 * Whether a media query matches, kept up to date while the component is
 * shown. For what only the browser renders: a prerendered page cannot know.
 */
export function useMedia(query: string) {
  const list = import.meta.client ? window.matchMedia?.(query) : undefined
  const matches = ref(list?.matches ?? false)
  const onChange = (event: { matches: boolean }) => (matches.value = event.matches)
  list?.addEventListener('change', onChange)
  onScopeDispose(() => list?.removeEventListener('change', onChange))
  return matches
}
