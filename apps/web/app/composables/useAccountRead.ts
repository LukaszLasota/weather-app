import { onMounted, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import { ApiFailure, apiGet } from '~/utils/api'

/** Something about accounts, read from the API each time its part of a page opens. */
export function useAccountRead<T>(path: string, isIt: (value: unknown) => value is T) {
  const store = useAccountStore()
  const data = shallowRef<T | null>(null)
  /** Why the last read did not work; the data from before stay. */
  const failure = shallowRef<ApiFailure | null>(null)

  async function load() {
    failure.value = null
    try {
      const body = await apiGet<unknown>(path, {})
      if (!isIt(body)) throw new ApiFailure('unknown')
      data.value = body
    } catch (error) {
      failure.value = store.explain(error)
    }
  }
  onMounted(load)

  return { data, failure, load }
}
