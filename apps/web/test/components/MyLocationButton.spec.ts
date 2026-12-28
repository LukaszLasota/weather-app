import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MyLocationButton from '~/components/search/MyLocationButton.vue'
import { usePlacesStore } from '~/stores/places'
import { expectNoAxeViolations } from '../axe'

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))
mockNuxtImport('navigateTo', () => navigate)

function geolocation(answer: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: { getCurrentPosition: answer }
  })
}

beforeEach(() => navigate.mockReset())
afterEach(() => {
  vi.unstubAllGlobals()
  delete window.earlyTap
})

describe('MyLocationButton', () => {
  it('asks for no position before it is tapped', async () => {
    const ask = vi.fn()
    geolocation(ask)
    const wrapper = await mountSuspended(MyLocationButton)
    await new Promise((r) => setTimeout(r, 20))
    expect(ask).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('leaves alone a tap on a button that is gone', async () => {
    const ask = vi.fn()
    geolocation(ask)
    window.earlyTap = document.createElement('button')
    const wrapper = await mountSuspended(MyLocationButton)
    await new Promise((r) => setTimeout(r, 20))
    expect(ask).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('answers a tap from before the page came alive, once', async () => {
    const ask = vi.fn()
    geolocation(ask)
    const host = document.body.appendChild(document.createElement('div'))
    // As if EARLY_TAP_SCRIPT had kept a tap on the button about to come alive.
    Object.defineProperty(window, 'earlyTap', {
      configurable: true,
      get: () => host.querySelector('[data-early-tap]')
    })
    const wrapper = await mountSuspended(MyLocationButton, { attachTo: host })
    expect(ask).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(wrapper.get('button').text()).toBe('Finding your location…'))
    await wrapper.get('button').trigger('click')
    expect(ask).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('opens the forecast for the rounded position, as the visitor’s own', async () => {
    geolocation((ok) =>
      ok({ coords: { latitude: 50.06143, longitude: 19.93658 } } as GeolocationPosition)
    )
    const wrapper = await mountSuspended(MyLocationButton)
    await wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/en/place/@50.06,19.94'))
    expect(usePlacesStore().isOwnPosition('@50.06,19.94')).toBe(true)
  })

  it('explains a refusal instead of leaving the page empty', async () => {
    geolocation((_ok, fail) => fail!({ code: 1 } as GeolocationPositionError))
    const host = document.body.appendChild(document.createElement('div'))
    const wrapper = await mountSuspended(MyLocationButton, { attachTo: host })
    await wrapper.get('button').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain('The browser did not share your location.')
    )
    expect(navigate).not.toHaveBeenCalled()
    await expectNoAxeViolations(host, { isolated: true })
    wrapper.unmount()
  })

  it('stays put when the answer comes after leaving the page', async () => {
    let answer!: PositionCallback
    geolocation((ok) => {
      answer = ok
    })
    const wrapper = await mountSuspended(MyLocationButton)
    await wrapper.get('button').trigger('click')
    wrapper.unmount()
    answer({ coords: { latitude: 50.06143, longitude: 19.93658 } } as GeolocationPosition)
    await new Promise((r) => setTimeout(r, 20))
    expect(navigate).not.toHaveBeenCalled()
  })
})
