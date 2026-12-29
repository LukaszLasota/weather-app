import { type PushSettings, type PushSettingsChange, firstPushSettings } from '@weatherhub/shared'
import { computed, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { usePlacesStore } from '~/stores/places'
import { type ApiFailure, apiSend } from '~/utils/api'
import { isPushSettings } from '~/utils/push'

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
  const changed = shallowRef<PushSettingsChange>({})
  const settings = computed<PushSettings>(() => ({
    ...(saved() ?? firstPushSettings(places.places)),
    ...changed.value
  }))
  const failure = shallowRef<{ why: ApiFailure; lost: PushSettingsChange } | null>(null)
  let saving = false

  /** A place removed from the list does not come back by itself. */
  const listed = (ids: number[]) => (sync.hasRead ? ids.filter(places.has) : ids)

  async function choose(change: PushSettingsChange) {
    changed.value = { ...changed.value, ...change }
    failure.value = null
    if (saving) return
    saving = true
    try {
      // Only the last of the choices made while one is being saved goes next.
      while (Object.keys(changed.value).length > 0) {
        const sent = changed.value
        const change = sent.places ? { ...sent, places: listed(sent.places) } : sent
        const body = { accountId, settings: change }
        const now = await apiSend<unknown>('PUT', '/api/account/push/settings', { body })
        onSaved(isPushSettings(now) ? now : { ...settings.value, ...change })
        changed.value = without(changed.value, sent)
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

/** What was chosen after `sent` went, or is not in it. */
const without = (changed: PushSettingsChange, sent: PushSettingsChange): PushSettingsChange =>
  Object.fromEntries(
    Object.entries(changed).filter(([name, value]) => sent[name as keyof typeof sent] !== value)
  )
