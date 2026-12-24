import { onMounted, onScopeDispose } from 'vue'

/** Runs `reset` when "back" shows this page as it was left, without loading it. */
export function usePageShownAgain(reset: () => void) {
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) reset()
  }
  onMounted(() => window.addEventListener('pageshow', onPageShow))
  onScopeDispose(() => {
    if (import.meta.client) window.removeEventListener('pageshow', onPageShow)
  })
}
