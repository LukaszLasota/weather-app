import type { AccountOptions, SignInProvider } from '@weatherhub/shared'
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { ApiFailure, apiGet, apiSend } from '~/utils/api'

const isOptions = (value: unknown): value is AccountOptions => {
  const v = value as Partial<AccountOptions> | null | undefined
  return [v?.password, v?.google, v?.github].every((way) => typeof way === 'boolean')
}
const isRedirect = (value: unknown): value is { url: string } => {
  const url = (value as { url?: unknown } | null | undefined)?.url
  return typeof url === 'string' && url.startsWith('https://')
}
const asFailure = (error: unknown) =>
  error instanceof ApiFailure ? error : new ApiFailure('unknown', null, { cause: error })

/** The ways to sign in that work now, and leaving for Google or GitHub. */
export function useSignIn() {
  const { locale } = useI18n()
  const options = shallowRef<AccountOptions | null>(null)
  /** Why the ways to sign in are not known. */
  const failure = shallowRef<ApiFailure | null>(null)
  /** Where the browser is about to go. */
  const leavingFor = ref<SignInProvider | null>(null)
  /** Why it did not. */
  const startFailure = shallowRef<ApiFailure | null>(null)

  async function load() {
    failure.value = null
    try {
      const body = await apiGet<unknown>('/api/account/options', {})
      if (!isOptions(body)) throw new ApiFailure('unknown')
      options.value = body
    } catch (error) {
      failure.value = asFailure(error)
    }
  }

  // Whoever has gone to another page meanwhile stays there.
  const gone = new AbortController()

  async function start(provider: SignInProvider) {
    if (leavingFor.value) return
    leavingFor.value = provider
    startFailure.value = null
    try {
      const body = await apiSend<unknown>('POST', `/api/auth/sign-in/${provider}`, {
        body: { lang: locale.value },
        signal: gone.signal
      })
      if (!isRedirect(body)) throw new ApiFailure('unknown')
      await navigateTo(body.url, { external: true })
    } catch (error) {
      startFailure.value = asFailure(error)
      leavingFor.value = null
    }
  }

  // "Back" from the provider can show this page as it was left.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) leavingFor.value = null
  }
  onMounted(() => {
    void load()
    window.addEventListener('pageshow', onPageShow)
  })
  onScopeDispose(() => {
    gone.abort()
    if (import.meta.client) window.removeEventListener('pageshow', onPageShow)
  })

  return { options, failure, leavingFor, startFailure, load, start }
}
