import type { SignInProvider } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import { ApiFailure, apiSend } from '~/utils/api'

const isRedirect = (value: unknown): value is { url: string } => {
  const url = (value as { url?: unknown } | null | undefined)?.url
  return typeof url === 'string' && url.startsWith('https://')
}

export const PROVIDER_NAMES: Record<SignInProvider, string> = { google: 'Google', github: 'GitHub' }

/** Leaving for Google or GitHub, to sign in or to add one of them to the account. */
export function useSignIn() {
  const { locale } = useI18n()
  const account = useAccountStore()
  /** Where the browser is about to go. */
  const leavingFor = ref<SignInProvider | null>(null)
  /** Why it did not. */
  const startFailure = shallowRef<ApiFailure | null>(null)
  // Whoever has gone to another page meanwhile stays there.
  const gone = new AbortController()

  async function leave(provider: SignInProvider, path: string, more: { accountId?: string } = {}) {
    if (leavingFor.value) return
    leavingFor.value = provider
    startFailure.value = null
    try {
      const body = await apiSend<unknown>('POST', `${path}/${provider}`, {
        body: { lang: locale.value, ...more },
        signal: gone.signal
      })
      if (!isRedirect(body)) throw new ApiFailure('unknown')
      await navigateTo(body.url, { external: true })
    } catch (error) {
      startFailure.value = account.explain(error)
      leavingFor.value = null
    }
  }

  // "Back" from the provider can show this page as it was left.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) leavingFor.value = null
  }
  onMounted(() => window.addEventListener('pageshow', onPageShow))
  onScopeDispose(() => {
    gone.abort()
    if (import.meta.client) window.removeEventListener('pageshow', onPageShow)
  })

  return {
    leavingFor,
    startFailure,
    start: (provider: SignInProvider) => leave(provider, '/api/auth/sign-in'),
    link: (provider: SignInProvider, accountId: string) =>
      leave(provider, '/api/account/sign-in-methods', { accountId })
  }
}
