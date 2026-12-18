import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createError, useNuxtApp } from '#imports'
import ErrorPage from '~/error.vue'
import { expectNoAxeViolations } from '../axe'

afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('error.vue', () => {
  it('says the page does not exist and links home, in the page language', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await mountSuspended(ErrorPage, {
      route: '/pl/nie-ma',
      props: { error: createError({ statusCode: 404 }) },
      attachTo: document.body
    })
    expect(wrapper.get('h1').text()).toBe('Nie ma takiej strony')
    const home = wrapper.get('main a[href="/pl"]')
    expect(home.text()).toBe('Wróć na Start')
    // The error page replaces app.vue, so it sets the page language itself.
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('pl-PL'))
    // No English twin of an unknown page: the language link goes to the English home.
    expect(wrapper.get('a[hreflang]').attributes('href')).toBe('/en')
    await expectNoAxeViolations(wrapper.element)
    wrapper.unmount()
  })

  it('reports other errors as something going wrong', async () => {
    const wrapper = await mountSuspended(ErrorPage, {
      route: '/en',
      props: { error: createError({ statusCode: 500 }) }
    })
    expect(wrapper.get('h1').text()).toBe('Something went wrong')
    expect(wrapper.get('main a[href="/en"]').text()).toBe('Back to home')
    wrapper.unmount()
  })
})
