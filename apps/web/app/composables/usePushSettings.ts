import { type PushSettings, firstPushSettings } from '@weatherhub/shared'
import { computed, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { usePlacesStore } from '~/stores/places'
import { type ApiFailure, apiSend } from '~/utils/api'

/**
 * What the notifications of an account are about. Each change is shown and
 * saved at once; one that could not be saved is taken back, and can be tried
 * again.
 */
export function usePushSettings(
  accountId: string,
  saved: () => PushSettings | null,
  onSaved: (settings: PushSettings) => void
) {
  const store = useAccountStore()
  const sync = useAccountSyncStore()
  const places = usePlacesStore()

  /** Changed here and not saved yet: over what is saved, which another device may change too. */
  const changed = shallowRef<Partial<PushSettings>>({})
  const settings = computed<PushSettings>(() => ({
    ...(saved() ?? firstPushSettings(places.places)),
    ...changed.value
  }))
  const failure = shallowRef<{ why: ApiFailure; lost: Partial<PushSettings> } | null>(null)
  let saving = false

  /** A place removed from the list does not come back by itself. */
  const listed = (ids: number[]) => (sync.hasRead ? ids.filter(places.has) : ids)

  async function choose(change: Partial<PushSettings>) {
    changed.value = { ...changed.value, ...change }
    failure.value = null
    if (saving) return
    saving = true
    try {
      // Only the last of the choices made while one is being saved goes next.
      let sent: Partial<PushSettings> | undefined
      while (sent !== changed.value) {
        sent = changed.value
        const next = { ...settings.value, places: listed(settings.value.places) }
        const body = { accountId, settings: next }
        await apiSend('PUT', '/api/account/push/settings', { body })
        onSaved(next)
      }
    } catch (error) {
      failure.value = { why: store.explain(error), lost: changed.value }
    } finally {
      changed.value = {}
      saving = false
    }
  }

  const retry = () => (failure.value ? choose(failure.value.lost) : undefined)

  return { settings, choose, failure, retry }
}
