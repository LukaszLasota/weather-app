import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import InstallApp from '~/components/layout/InstallApp.vue'
import { INSTALL_SCRIPT } from '~/utils/install'
import { expectNoAxeViolations } from '../axe'

/** What Chromium sends once it could install the site. */
class Offer extends Event {
  readonly prompt = vi.fn<() => Promise<unknown>>(async () => {})
  readonly userChoice: Promise<{ outcome: string }>
  constructor(outcome = 'accepted') {
    super('beforeinstallprompt', { cancelable: true })
    this.userChoice = Promise.resolve({ outcome })
  }
}
const offer = (event: Offer) => {
  window.dispatchEvent(event)
  return event
}

/** How Safari says whether the page runs as an app; other browsers say nothing. */
function inSafari({ standalone, touch }: { standalone: boolean; touch: number }) {
  Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true })
  vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(touch)
}

let wrapper: Awaited<ReturnType<typeof mountSuspended>> | undefined
const mount = async () => {
  wrapper = await mountSuspended(InstallApp, { attachTo: document.body })
  return wrapper
}
const button = () => wrapper!.find('button')
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')

// The script of <head>, once for the page as there.
new Function(INSTALL_SCRIPT)()

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('pl')
})
afterEach(async () => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  window.installOffer = undefined
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'standalone')
  await useNuxtApp().$i18n.setLocale('en')
})

describe('installing the app', () => {
  it('shows nothing where the browser cannot install', async () => {
    await mount()
    expect(button().exists()).toBe(false)
  })

  it('asks the browser, which had offered it before the page was ready', async () => {
    const event = offer(new Offer())
    // Else Chrome on a phone shows a bar of its own over the page.
    expect(event.defaultPrevented).toBe(true)
    await mount()
    expect(button().text()).toBe('Zainstaluj aplikację')
    // The browser's own question, not a window of the page.
    expect(button().attributes('aria-haspopup')).toBeUndefined()
    await button().trigger('click')
    expect(event.prompt).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(button().exists()).toBe(false))
  })

  it('takes an offer that comes later, and a new one after a refusal', async () => {
    await mount()
    offer(new Offer('dismissed'))
    await vi.waitFor(() => expect(button().exists()).toBe(true))
    await button().trigger('click')
    await vi.waitFor(() => expect(button().exists()).toBe(false))

    const second = offer(new Offer())
    await vi.waitFor(() => expect(button().exists()).toBe(true))
    await button().trigger('click')
    expect(second.prompt).toHaveBeenCalledOnce()
  })

  it('goes away when the app was installed from the menu of the browser', async () => {
    offer(new Offer())
    await mount()
    expect(button().exists()).toBe(true)
    window.dispatchEvent(new Event('appinstalled'))
    await vi.waitFor(() => expect(button().exists()).toBe(false))
  })

  it('leaves the focus on the page when the button goes away', async () => {
    const main = document.createElement('main')
    main.id = 'main'
    main.tabIndex = -1
    document.body.append(main)
    offer(new Offer())
    await mount()
    button().element.focus()
    await button().trigger('click')
    await vi.waitFor(() => expect(document.activeElement).toBe(main))
  })

  it('survives a browser that refuses to ask', async () => {
    const event = new Offer()
    event.prompt.mockRejectedValue(new Error('not allowed'))
    offer(event)
    await mount()
    await button().trigger('click')
    await vi.waitFor(() => expect(button().exists()).toBe(false))
  })

  it('says how to do it on an iPhone, and gives the focus back', async () => {
    inSafari({ standalone: false, touch: 5 })
    await mount()
    expect(button().attributes('aria-haspopup')).toBe('dialog')
    await button().trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()!.textContent).toContain('Do ekranu początkowego')
    expect(dialog()!.querySelectorAll('ol > li')).toHaveLength(3)
    await expectNoAxeViolations(dialog()!, { isolated: true })
    dialog()!.querySelector('button')!.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(document.activeElement).toBe(button().element)
  })

  it('shows nothing in the app itself', async () => {
    inSafari({ standalone: true, touch: 5 })
    await mount()
    expect(button().exists()).toBe(false)
  })

  it('shows nothing on a Mac, where these steps are not to be found', async () => {
    inSafari({ standalone: false, touch: 0 })
    await mount()
    expect(button().exists()).toBe(false)
  })
})
