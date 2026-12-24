import { type ComputedRef, type Ref, computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import type { ApiFailure } from '~/utils/api'

export interface AccountFormState {
  busy: Ref<boolean>
  /** Why the last try did not work. */
  failure: Ref<ApiFailure | null>
  /** False when a field has to be corrected first, or it did not work. */
  submit: () => Promise<boolean>
}

interface AccountForm<Field extends string> {
  /** What is wrong with each field now, or an empty text. */
  checks: Record<Field, () => string>
  send: (signal: AbortSignal) => Promise<unknown>
  /** Once it has worked. Without it someone is signed in now, and their account page opens. */
  done?: () => void
  /** Emptied once it has worked: on a shared computer "back" must not bring it up. */
  password?: Ref<string>
}

/**
 * A form about an account: tells what is wrong with each field from the first
 * try on, and sends one request at a time.
 */
export function useAccountForm<Field extends string>({
  checks,
  send,
  done,
  password
}: AccountForm<Field>): AccountFormState & {
  errors: ComputedRef<Record<Field, string>>
  /** Starts anew; the other fields keep what is in them. */
  reset: () => void
} {
  const { locale } = useI18n()
  const account = useAccountStore()
  const tried = ref(false)
  const busy = ref(false)
  const failure = shallowRef<ApiFailure | null>(null)
  // Whoever has gone to another page meanwhile stays there.
  const gone = new AbortController()

  const problems = () =>
    Object.fromEntries(
      Object.entries<() => string>(checks).map(([field, check]) => [field, check()])
    ) as Record<Field, string>
  const nothing = Object.fromEntries(Object.keys(checks).map((field) => [field, '']))
  const errors = computed(() => (tried.value ? problems() : (nothing as Record<Field, string>)))

  function reset() {
    tried.value = false
    failure.value = null
    if (password) password.value = ''
  }

  async function submit(): Promise<boolean> {
    if (busy.value) return true
    tried.value = true
    failure.value = null
    if (Object.values(errors.value).some(Boolean)) return false
    busy.value = true
    try {
      await send(gone.signal)
    } catch (error) {
      if (!gone.signal.aborted) failure.value = account.explain(error)
      busy.value = false
      return false
    }
    reset()
    if (done) {
      busy.value = false
      done()
    }
    // Loaded anew, as on the way back from Google or GitHub: whatever this tab
    // knew about another account goes. Busy until then, because signing in once
    // more would end the session that has just begun.
    else await navigateTo(`/${locale.value}/account/`, { external: true })
    return true
  }

  usePageShownAgain(() => {
    busy.value = false
    reset()
  })
  onScopeDispose(() => gone.abort())

  return { busy, failure, errors, submit, reset }
}
