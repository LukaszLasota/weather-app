// No schemas here: the web app takes this function as a value.
import type { PushSettings } from './push-settings.js'

/** What notifications are about until someone chooses: every warning, for every saved place, and no weather. */
export const firstPushSettings = (places: readonly { id: number }[]): PushSettings => ({
  places: places.map(({ id }) => id),
  warnings: 1,
  weather: []
})
