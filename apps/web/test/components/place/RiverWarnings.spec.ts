import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { useNuxtApp } from '#imports'
import RiverWarnings from '~/components/place/RiverWarnings.vue'
import type { RiverWarnings as State } from '~/composables/usePlaceWarnings'
import { expectNoAxeViolations } from '../../axe'
import { WARNINGS_NOW, droughtFixture, riseFixture } from '../../warnings-fixture'

const show = (change: Partial<State> = {}) =>
  mountSuspended(RiverWarnings, {
    props: {
      state: {
        status: 'ready',
        voivodeship: '12',
        warnings: [riseFixture()],
        staleSince: null,
        complete: true,
        now: WARNINGS_NOW,
        ...change
      }
    },
    attachTo: document.body
  })
const at = (hours: number) => new Date(WARNINGS_NOW + hours * 3_600_000).toISOString()

afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('RiverWarnings', () => {
  it('names the level, the event, the hours and the catchment in the voivodeship', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await show()
    const summary = wrapper.get('summary').text()
    expect(summary).toContain('Ostrzeżenie 1. stopnia: Gwałtowne wzrosty stanów wody')
    expect(summary).toContain('do 18:00')
    expect(summary).toContain('zlewnia Soły')
    expect(summary).not.toContain('Odry')
    expect(wrapper.get('details').text()).toContain('Możliwe są wzrosty stanów wody.')
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it('gives a drought no level and no end, in the language of the page', async () => {
    const wrapper = await show({ warnings: [droughtFixture()] })
    const summary = wrapper.get('summary').text()
    expect(summary).toContain('Hydrological drought')
    expect(summary).toContain('until further notice')
    expect(summary).not.toMatch(/Level|null/)
    expect(wrapper.get('summary [lang="pl"]').text()).toBe('zlewnia Raby')
    wrapper.unmount()
  })

  it('puts the droughts in one line after the floods, their common remark once', async () => {
    const wrapper = await show({
      warnings: [
        riseFixture(),
        droughtFixture({ id: 'd1' }),
        droughtFixture({
          id: 'd2',
          from: at(2),
          areas: [{ voivodeship: '12', description: 'zlewnia Skawy' }]
        })
      ]
    })
    const rows = wrapper.findAll('details')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.get('summary').text()).toContain('Level 1 warning')
    expect(rows[1]!.get('summary').text()).toMatch(/Hydrological drought\s*areas: 2/)
    const inside = rows[1]!.text()
    expect(inside).toContain('zlewnia Raby, until further notice')
    expect(inside).toContain('zlewnia Skawy, from 15:00 until further notice')
    expect(inside.split('Uwaga o suszy.')).toHaveLength(2)
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it('tells "none" from "not checked" and from an old list', async () => {
    const none = await show({ warnings: [] })
    expect(none.text()).toContain('No river warnings from IMGW (Lesser Poland).')
    none.unmount()

    const failed = await show({ status: 'error', voivodeship: null, warnings: [] })
    expect(failed.text()).toContain('could not be checked')
    expect(failed.text()).not.toContain('No river warnings')
    failed.unmount()

    const kept = await show({ status: 'error' })
    expect(kept.findAll('summary')).toHaveLength(1)
    expect(kept.text()).toContain('could not be checked')
    kept.unmount()

    const stale = await show({ warnings: [], staleSince: at(-1) })
    expect(stale.text()).toContain('No river warnings from IMGW (Lesser Poland), data from 12:00.')
    stale.unmount()

    const old = await show({ staleSince: at(-1) })
    expect(old.text()).toContain('Warnings as of 12:00.')
    old.unmount()

    const incomplete = await show({ warnings: [], complete: false })
    expect(incomplete.text()).toContain('Not all of IMGW’s river warnings could be read')
    expect(incomplete.text()).not.toContain('No river warnings')
    incomplete.unmount()

    const loading = await show({ status: 'loading', warnings: [] })
    expect(loading.find('.animate-pulse').exists()).toBe(true)
    expect(loading.text()).not.toContain('No river warnings')
    loading.unmount()
  })
})
