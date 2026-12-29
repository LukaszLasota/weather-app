import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { useNuxtApp } from '#imports'
import PlaceNotifications from '~/components/place/PlaceNotifications.vue'
import type { PlaceWarnings } from '~/composables/usePlaceWarnings'
import { useAccountStore } from '~/stores/account'
import { accountFixture } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'
import { MIELEC_COUNTY, WARNINGS_NOW, warningFixture } from '../../warnings-fixture'

registerEndpoint('/api/account', () => accountFixture())
const show = async (warnings: PlaceWarnings['warnings'] = [warningFixture()]) => {
  await useNuxtApp().$i18n.setLocale('pl')
  const state: PlaceWarnings = {
    status: 'ready',
    county: MIELEC_COUNTY,
    warnings,
    staleSince: null,
    complete: true,
    now: WARNINGS_NOW
  }
  return mountSuspended(PlaceNotifications, { props: { state }, attachTo: document.body })
}
afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('PlaceNotifications', () => {
  it('invites a guest under a warning, and only there', async () => {
    const wrapper = await show()
    expect(wrapper.text()).toBe(
      'Chcesz dostać takie ostrzeżenie na telefon? Załóż konto albo zaloguj się.'
    )
    expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual([
      '/pl/account/sign-up',
      '/pl/account/sign-in'
    ])
    await expectNoAxeViolations(wrapper.element, { isolated: true })
    wrapper.unmount()
    const without = await show([])
    expect(without.text()).toBe('')
    without.unmount()
  })

  it('leads someone who is signed in to the settings', async () => {
    await useAccountStore().load()
    const wrapper = await show()
    expect(wrapper.text()).toBe('Ustaw powiadomienia')
    expect(wrapper.get('a').attributes('href')).toMatch(/^\/pl\/account\/?#notifications$/)
    wrapper.unmount()
  })
})
