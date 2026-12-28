import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { placeFixture, tileFixture } from '../../test/dashboard-fixture'
import { useDashboardStore } from '../stores/dashboard'
import { usePlacesStore } from '../stores/places'
import { clearAskedNames, usePlaceName } from './usePlaceName'

const asked: (string | null)[] = []
registerEndpoint('/api/places/1', (event: { path: string }) => {
  asked.push(new URL(event.path, 'http://x').searchParams.get('lang'))
  return { id: 1, name: 'Place 1' }
})

/** The name each tile of the dashboard shows. */
const Names = defineComponent(() => {
  const dashboard = useDashboardStore()
  const names = (dashboard.tiles ?? []).map((_, index) =>
    usePlaceName(() => dashboard.tiles?.[index]?.place ?? null)
  )
  return () => h('p', names.map((name) => name.value).join(', '))
})
const settled = () => new Promise((resolve) => setTimeout(resolve, 50))

beforeEach(() => {
  asked.length = 0
  clearAskedNames()
  useDashboardStore().clear()
  usePlacesStore().clear()
})

describe('the name of a place on the dashboard', () => {
  it('is asked for once in the other language, however many tiles it has', async () => {
    for (const kind of ['now', 'air', 'days'] as const) useDashboardStore().add(tileFixture(kind))
    const wrapper = await mountSuspended(Names, { route: '/en/privacy' })
    await vi.waitFor(() => expect(wrapper.text()).toBe('Place 1, Place 1, Place 1'))
    await settled()
    expect(asked).toEqual(['en'])
    wrapper.unmount()
  })

  it('is taken from another copy of the place that has it', async () => {
    useDashboardStore().add(tileFixture('now'))
    usePlacesStore().add(placeFixture(1, { pl: 'Miejsce 1', en: 'Saved 1' }))
    const wrapper = await mountSuspended(Names, { route: '/en/privacy' })
    await vi.waitFor(() => expect(wrapper.text()).toBe('Saved 1'))
    await settled()
    expect(asked).toEqual([])
    wrapper.unmount()
  })

  it('is not asked for once the tile has gone', async () => {
    let arrive = () => {}
    registerEndpoint(
      '/api/places/2',
      () => new Promise((resolve) => (arrive = () => resolve({ id: 2, name: 'Place 2' })))
    )
    useDashboardStore().add(tileFixture('now', 2))
    useDashboardStore().add(tileFixture('now', 1))
    const wrapper = await mountSuspended(Names, { route: '/en/privacy' })
    // The second question waits for the answer to the first.
    useDashboardStore().remove('now:1')
    await vi.waitFor(() => {
      arrive()
      expect(wrapper.text()).toMatch(/^Place 2,/)
    })
    await settled()
    expect(asked).toEqual([])
    wrapper.unmount()
  })
})
