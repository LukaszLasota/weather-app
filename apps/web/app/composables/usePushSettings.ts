import { type PushSettings, firstPushSettings } from '@weatherhub/shared'
import { computed, shallowRef } from 'vue'
import { useAccountStore } from '~/stores/account'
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
  const places = usePlacesStore()

  /** Chosen here and not saved yet. */
  const chosen = shallowRef<PushSettings | null>(null)
  const settings = computed(() => chosen.value ?? saved() ?? firstPushSettings(places.places))
  const failure = shallowRef<{ why: ApiFailure; lost: PushSettings } | null>(null)
  let saving = false

  async function choose(change: Partial<PushSettings>) {
    const next = { ...settings.value, ...change }
    // A place removed from the list since then does not come back by itself.
    chosen.value = { ...next, places: next.places.filter(places.has) }
    failure.value = null
    if (saving) return
    saving = true
    try {
      // Only the last of the choices made while one is being saved goes next.
      while (chosen.value) {
        const settings: PushSettings = chosen.value
        await apiSend('PUT', '/api/account/push/settings', { body: { accountId, settings } })
        onSaved(settings)
        if (chosen.value === settings) chosen.value = null
      }
    } catch (error) {
      failure.value = { why: store.explain(error), lost: chosen.value! }
      chosen.value = null
    } finally {
      saving = false
    }
  }

  const retry = () => (failure.value ? choose(failure.value.lost) : undefined)

  return { settings, choose, failure, retry }
}
