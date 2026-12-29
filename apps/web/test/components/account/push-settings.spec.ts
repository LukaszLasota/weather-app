import type { PushSettings, PushSettingsChange } from '@weatherhub/shared'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ref, toRaw } from 'vue'
import { useNuxtApp } from '#imports'
import AccountPushSettings from '~/components/account/AccountPushSettings.vue'
import { clearKnownCounties } from '~/composables/usePlaceWarnings'
import { useAccountSyncStore } from '~/stores/account-sync'
import { usePlacesStore } from '~/stores/places'
import { useSettingsStore } from '~/stores/settings'
import { apiError, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'
import { placeFixture } from '../../dashboard-fixture'
import { KRAKOW_COUNTY, MIELEC_COUNTY } from '../../warnings-fixture'

const KRAKOW = { ...placeFixture(1, { pl: 'Kraków' }), latitude: 50.06, longitude: 19.94 }
const MIELEC = { ...placeFixture(2, { pl: 'Mielec' }), latitude: 50.29, longitude: 21.42 }
const PRAGUE = {
  ...placeFixture(3, { pl: 'Praga', en: 'Prague' }),
  country: 'Czechy',
  latitude: 50.09,
  longitude: 14.42
}
const ROME = { ...placeFixture(4, { pl: 'Rzym' }), country: null, latitude: 41.9, longitude: 12.5 }

let counties: () => unknown
let answer: () => unknown
let sent: PushSettingsChange[] = []
/** What the API has. */
let kept: PushSettings
registerEndpoint('/api/counties', () => counties())
registerEndpoint('/api/account/push/settings', {
  method: 'PUT',
  handler: async (event) => {
    const { accountId, settings } = JSON.parse(await sentTo(event)) as {
      accountId: string
      settings: PushSettingsChange
    }
    expect(accountId).toBe('account-1')
    sent.push(settings)
    const refusal = await answer()
    return refusal ?? (kept = { ...kept, ...settings })
  }
})
registerEndpoint('/api/account', () => apiError(503, 'accounts_unavailable'))
const done = () => undefined
/** Whether this tab has read the places of the account. */
const placesRead = (read: boolean) =>
  Object.assign(toRaw(useAccountSyncStore()), { hasRead: ref(read) })

beforeEach(() => {
  sent = []
  answer = done
  counties = () => ({ counties: [KRAKOW_COUNTY, MIELEC_COUNTY, null] })
  clearKnownCounties()
  placesRead(true)
  usePlacesStore().replace([KRAKOW, MIELEC, PRAGUE, ROME])
})
afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(saved: PushSettings | null, lang: 'pl' | 'en' = 'pl') {
  kept = saved ?? { places: [1, 2, 3, 4], warnings: 1, weather: [] }
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(AccountPushSettings, {
    props: {
      accountId: 'account-1',
      saved,
      onSaved: (settings: PushSettings) => void wrapper.setProps({ saved: settings })
    },
    attachTo: document.body
  })
  const boxes = () => wrapper.findAll<HTMLInputElement>('input')
  const box = (name: string) => boxes().find((one) => labelOf(one.element).startsWith(name))!
  const checked = () =>
    boxes()
      .filter((one) => one.element.checked)
      .map((one) => labelOf(one.element))
  return { wrapper, box, checked }
}
const labelOf = (input: HTMLInputElement) =>
  [...input.closest('label')!.querySelectorAll('span span')]
    .map((one) => one.textContent)
    .join(': ')
const NOTHING = 'Nic nie przyjdzie'

it('shows what was saved, each place with its county', async () => {
  const { wrapper, checked } = await open({ places: [1, 3], warnings: 2, weather: [] })
  await vi.waitFor(() =>
    expect(
      wrapper.findAll('label').map((one) => labelOf(one.get('input').element as HTMLInputElement))
    ).toEqual([
      'Kraków: miasto Kraków',
      'Mielec: powiat mielecki',
      'Praga: Czechy: bez ostrzeżeń IMGW, tylko pogoda',
      'Rzym: Za granicą: bez ostrzeżeń IMGW, tylko pogoda',
      'Wszystkie: 1., 2. i 3. stopień',
      'Od 2. stopnia: 2. i 3. stopień',
      'Tylko 3. stopień: najpoważniejsze',
      'Nie wysyłaj',
      'Mróz: poniżej 0\u00a0°C, zimą bywa codziennie',
      'Upał: od 30\u00a0°C',
      'Silny wiatr: porywy od 70\u00a0km/h',
      'Ulewa: od 20\u00a0mm w ciągu dnia, także śniegu'
    ])
  )
  expect(checked()).toEqual([
    'Kraków: miasto Kraków',
    'Praga: Czechy: bez ostrzeżeń IMGW, tylko pogoda',
    'Od 2. stopnia: 2. i 3. stopień'
  ])
  expect(wrapper.text()).not.toContain(NOTHING)
  await expectNoAxeViolations(wrapper.element, { isolated: true })
  wrapper.unmount()
})

it('starts with everything, and does without the counties', async () => {
  counties = () => apiError(503, 'unavailable')
  const { wrapper, checked } = await open(null)
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(checked()).toEqual([
    'Kraków',
    'Mielec',
    'Praga',
    'Rzym: Za granicą: bez ostrzeżeń IMGW, tylko pogoda',
    'Wszystkie: 1., 2. i 3. stopień'
  ])
  wrapper.unmount()
})

it('saves each change at once', async () => {
  const { wrapper, box } = await open({ places: [1, 2, 99], warnings: 1, weather: [] })
  await box('Mielec').setValue(false)
  // Without a place that is not on the list any more.
  await vi.waitFor(() => expect(sent).toEqual([{ places: [1] }]))
  await vi.waitFor(() =>
    expect(wrapper.props('saved')).toEqual({ places: [1], warnings: 1, weather: [] })
  )
  await box('Nie wysyłaj').setValue()
  await vi.waitFor(() => expect(sent[1]).toEqual({ warnings: null }))
  expect(wrapper.text()).toContain(NOTHING)
  await box('Tylko 3.').setValue()
  await vi.waitFor(() => expect(sent[2]).toEqual({ warnings: 3 }))
  expect(wrapper.text()).not.toContain(NOTHING)
  await box('Kraków').setValue(false)
  await vi.waitFor(() => expect(sent[3]).toEqual({ places: [] }))
  expect(wrapper.text()).toContain(NOTHING)
  wrapper.unmount()
})

it('has something to send with the weather alone, in the units of the page', async () => {
  useSettingsStore().temperatureUnit = 'f'
  const { wrapper, box } = await open({ places: [1], warnings: null, weather: [] })
  expect(wrapper.text()).toContain(NOTHING)
  expect(labelOf(box('Mróz').element)).toContain('32\u00a0°F')
  await box('Mróz').setValue(true)
  await vi.waitFor(() => expect(sent.at(-1)).toEqual({ weather: ['frost'] }))
  expect(wrapper.text()).not.toContain(NOTHING)
  await box('Upał').setValue(true)
  await vi.waitFor(() => expect(sent.at(-1)?.weather).toEqual(['frost', 'heat']))
  await box('Mróz').setValue(false)
  await vi.waitFor(() => expect(sent.at(-1)?.weather).toEqual(['heat']))
  useSettingsStore().temperatureUnit = 'c'
  wrapper.unmount()
})

it('leaves out no place before it knows which ones the account has', async () => {
  placesRead(false)
  const { wrapper, box } = await open({ places: [1, 99], warnings: 1, weather: ['wind'] })
  await box('Mielec').setValue(true)
  await vi.waitFor(() => expect(sent).toEqual([{ places: [1, 99, 2] }]))
  wrapper.unmount()
})

it('saves together the changes made while one is being saved', async () => {
  const answers: (() => void)[] = []
  answer = () => new Promise((resolve) => answers.push(() => resolve(undefined)))
  const { wrapper, box, checked } = await open({ places: [1], warnings: 1, weather: [] })
  await box('Od 2.').setValue()
  await vi.waitFor(() => expect(answers).toHaveLength(1))
  await box('Tylko 3.').setValue()
  await box('Mielec').setValue(true)
  expect(sent).toHaveLength(1)
  answers[0]!()
  await vi.waitFor(() => expect(answers).toHaveLength(2))
  expect(checked().map((one) => one.split(':')[0])).toEqual([
    'Kraków',
    'Mielec',
    'Tylko 3. stopień'
  ])
  answers[1]!()
  await vi.waitFor(() =>
    expect(wrapper.props('saved')).toEqual({ places: [1, 2], warnings: 3, weather: [] })
  )
  expect(sent).toHaveLength(2)
  wrapper.unmount()
})

it('takes back a change it could not save, and tries it again', async () => {
  answer = () => apiError(503, 'accounts_unavailable')
  const { wrapper, box, checked } = await open({ places: [1], warnings: 1, weather: [] })
  await box('Mielec').setValue(true)
  await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
  expect(wrapper.get('[role="alert"]').text()).toContain('Nie udało się zapisać zmiany')
  expect(wrapper.get('[role="alert"]').text()).toContain('ostatnie zapisane ustawienia')
  expect(box('Mielec').element.checked).toBe(false)
  await expectNoAxeViolations(wrapper.element, { isolated: true })
  answer = done
  const again = wrapper.findAll('button').find((one) => one.text() === 'Spróbuj ponownie')!
  again.element.focus()
  await again.trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.props('saved')).toEqual({ places: [1, 2], warnings: 1, weather: [] })
  )
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(checked().map((one) => one.split(':')[0])).toEqual(['Kraków', 'Mielec', 'Wszystkie'])
  await vi.waitFor(() => expect(wrapper.element.contains(document.activeElement)).toBe(true))
  wrapper.unmount()
})

it('leaves alone what was changed on another device since', async () => {
  answer = () => apiError(503, 'accounts_unavailable')
  const { wrapper, box } = await open({ places: [1], warnings: 1, weather: [] })
  await box('Mielec').setValue(true)
  await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
  kept = { places: [1], warnings: 3, weather: ['rain'] }
  answer = done
  const again = wrapper.findAll('button').find((one) => one.text() === 'Spróbuj ponownie')!
  await again.trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.props('saved')).toEqual({ places: [1, 2], warnings: 3, weather: ['rain'] })
  )
  wrapper.unmount()
})

it('tries again only what was not saved', async () => {
  const answers: ((refusal?: unknown) => void)[] = []
  answer = () => new Promise((resolve) => answers.push(resolve))
  const { wrapper, box, checked } = await open({ places: [1], warnings: 1, weather: [] })
  await box('Od 2.').setValue()
  await vi.waitFor(() => expect(answers).toHaveLength(1))
  await box('Mielec').setValue(true)
  answers[0]!()
  await vi.waitFor(() => expect(answers).toHaveLength(2))
  expect(sent).toEqual([{ warnings: 2 }, { places: [1, 2] }])
  answers[1]!(apiError(503, 'accounts_unavailable'))
  await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
  expect(checked().map((one) => one.split(':')[0])).toEqual(['Kraków', 'Od 2. stopnia'])
  kept = { ...kept, warnings: 3 }
  answer = done
  const again = wrapper.findAll('button').find((one) => one.text() === 'Spróbuj ponownie')!
  await again.trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.props('saved')).toEqual({ places: [1, 2], warnings: 3, weather: [] })
  )
  wrapper.unmount()
})

it('says what to do without a place', async () => {
  usePlacesStore().replace([])
  const { wrapper } = await open({ places: [1], warnings: 1, weather: [] }, 'en')
  expect(wrapper.text()).toContain('First add a place')
  expect(wrapper.text()).not.toContain('Nothing will come')
  await expectNoAxeViolations(wrapper.element, { isolated: true })
  wrapper.unmount()
})
