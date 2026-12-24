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

/**
 * A form about an account: tells what is wrong with each field from the first
 * try on, and sends one request at a time.
 */
export function useAccountForm<Field extends string>(
  /** What is wrong with each field now, or an empty text. */
  checks: Record<Field, () => string>,
  send: (signal: AbortSignal) => Promise<unknown>
): AccountFormState & { errors: ComputedRef<Record<Field, string>> } {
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

  async function submit(): Promise<boolean> {
    if (busy.value) return true
    tried.value = true
    failure.value = null
    if (Object.values(errors.value).some(Boolean)) return false
    busy.value = true
    try {
      await send(gone.signal)
      return true
    } catch (error) {
      if (!gone.signal.aborted) failure.value = account.explain(error)
      return false
    } finally {
      busy.value = false
    }
  }

  onScopeDispose(() => gone.abort())

  return { busy, failure, errors, submit }
}
