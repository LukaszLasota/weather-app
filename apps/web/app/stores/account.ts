import type { Account } from '@weatherhub/shared'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePersistedRef } from '~/composables/usePersistedRef'
import { ApiFailure, apiGet } from '~/utils/api'

export const ACCOUNT_KEY = 'weatherhub:account:v1'

/** Left in the browser by a sign-in: the session's cookie is not for scripts to see. */
interface Marker {
  id: string
}

const isMarker = (value: unknown): value is Marker | null =>
  value === null || typeof (value as Partial<Marker> | undefined)?.id === 'string'

function isAccount(value: unknown): value is Account {
  const v = value as Partial<Record<keyof Account, unknown>> | null | undefined
  return (
    typeof v?.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.email === 'string' &&
    typeof v.createdAt === 'string' &&
    (v.image === null || typeof v.image === 'string')
  )
}

/**
 * Who is signed in. Only the browser knows: the pages are the same for
 * everyone. Without the marker (weatherhub:account:v1) nothing asks the API,
 * so a guest sends no request about an account.
 */
export const useAccountStore = defineStore('account', () => {
  const marker = usePersistedRef<Marker | null>(ACCOUNT_KEY, null, isMarker)
  const account = shallowRef<Account | null>(null)
  const loading = ref(false)
  /** Why it is not known who is signed in; says nothing about being signed out. */
  const failure = shallowRef<ApiFailure | null>(null)
  /** Someone signed in here and has not signed out since, as far as this browser knows. */
  const signedIn = computed(() => marker.value !== null)

  let asking: Promise<void> | null = null

  /** Asks who is signed in; also right after a sign-in, before there is a marker. */
  function load(): Promise<void> {
    asking ??= ask().finally(() => (asking = null))
    return asking
  }

  async function ask(again = false): Promise<void> {
    loading.value = true
    failure.value = null
    const before = marker.value?.id
    const answer = await apiGet<unknown>('/api/account', {}).catch((error: unknown) => error)
    // Another tab signed in or out meanwhile: this answer may be from before that.
    if (marker.value?.id !== before) return ask(again)
    loading.value = false
    if (isAccount(answer)) {
      // One address serves everyone's photo: named after the account, or the
      // browser may show the last person's from its memory.
      const image = answer.image && `${answer.image}?of=${answer.id}`
      account.value = { ...answer, image }
      marker.value = { id: answer.id }
      return
    }
    const why = answer instanceof ApiFailure ? answer : new ApiFailure('unknown')
    // Only this answer means signed out; an outage or a firewall must not.
    if (why.code !== 'not_signed_in') failure.value = why
    // The same person may have signed in again in another tab while this one
    // waited, which leaves the marker as it was: only a second no counts.
    else if (marker.value && !again) return ask(true)
    else marker.value = null
  }

  // The marker is read once the page has hydrated, and follows other tabs.
  watch(
    () => marker.value?.id,
    (id) => {
      failure.value = null
      if (id === account.value?.id) return
      account.value = null
      if (id !== undefined) void load()
    },
    { immediate: true }
  )

  return { account, signedIn, loading, failure, load }
})
