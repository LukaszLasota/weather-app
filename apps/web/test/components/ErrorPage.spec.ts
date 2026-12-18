import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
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
