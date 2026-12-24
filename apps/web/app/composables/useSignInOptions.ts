import type { AccountOptions } from '@weatherhub/shared'
import { onMounted, shallowRef } from 'vue'
import { ApiFailure, apiGet, asFailure } from '~/utils/api'

const isOptions = (value: unknown): value is AccountOptions => {
  const v = value as Partial<AccountOptions> | null | undefined
  return [v?.password, v?.google, v?.github].every((way) => typeof way === 'boolean')
}

/** The ways to sign in that work now. */
export function useSignInOptions() {
  const options = shallowRef<AccountOptions | null>(null)
  /** Why they are not known. */
  const failure = shallowRef<ApiFailure | null>(null)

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
  onMounted(load)

  return { options, failure, load }
}
