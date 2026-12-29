import { onMounted, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import { ApiFailure, apiGet } from '~/utils/api'

/** Something about accounts, read from the API each time its part of a page opens. */
export function useAccountRead<T>(path: string, isIt: (value: unknown) => value is T) {
  const store = useAccountStore()
  const data = shallowRef<T | null>(null)
  /** Why the last read did not work; the data from before stay. */
  const failure = shallowRef<ApiFailure | null>(null)
  let last = 0
  let newest: Promise<void> | undefined

  /** Of several at once only the one asked for last counts; each is done when that one is. */
  async function load() {
    newest = read(++last)
    let awaited: typeof newest
    do {
      awaited = newest
      await awaited
    } while (awaited !== newest)
  }
  async function read(turn: number) {
    failure.value = null
    try {
      const body = await apiGet<unknown>(path, {})
      if (!isIt(body)) throw new ApiFailure('unknown')
      if (turn === last) data.value = body
    } catch (error) {
      const why = store.explain(error)
      if (turn === last) failure.value = why
    }
  }
  /** What has been asked for so far is out of date, because of a change made here. */
  const outdate = () => void last++
  onMounted(load)

  return { data, failure, load, outdate }
}
