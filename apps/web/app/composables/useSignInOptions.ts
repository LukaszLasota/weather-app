import type { AccountOptions } from '@weatherhub/shared'
import { useAccountRead } from './useAccountRead'

const isOptions = (value: unknown): value is AccountOptions => {
  const v = value as Partial<AccountOptions> | null | undefined
  return [v?.password, v?.google, v?.github].every((way) => typeof way === 'boolean')
}

/** The ways to sign in that work now. */
export function useSignInOptions() {
  const { data: options, failure, load } = useAccountRead('/api/account/options', isOptions)
  return { options, failure, load }
}
