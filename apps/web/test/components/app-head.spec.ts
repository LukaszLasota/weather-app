import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppHead, useNuxtApp } from '#imports'
import { useSettingsStore } from '~/stores/settings'
import { THEME_COLORS } from '~/utils/theme-script'

const Page = defineComponent({
  setup() {
    useAppHead()
    return () => h('p')
  }
})
const colors = () =>
  [...document.head.querySelectorAll('meta[name="theme-color"]')].map((meta) =>
    `${meta.getAttribute('media') ?? ''} ${meta.getAttribute('content')}`.trim()
  )

afterEach(async () => {
  useSettingsStore().theme = 'system'
  await useNuxtApp().$i18n.setLocale('en')
})

describe('the head of every page', () => {
  it('has the header’s colour for the bar around the page, in the theme shown', async () => {
    const wrapper = await mountSuspended(Page)
    await vi.waitFor(() =>
      expect(colors()).toEqual([
        `(prefers-color-scheme: light) ${THEME_COLORS.light}`,
        `(prefers-color-scheme: dark) ${THEME_COLORS.dark}`
      ])
    )
    useSettingsStore().theme = 'dark'
    await vi.waitFor(() => expect(colors()).toEqual([THEME_COLORS.dark]))
    wrapper.unmount()
  })

  it('takes that colour from the tokens', () => {
    const css = readFileSync(join(import.meta.dirname, '../../app/assets/css/tokens.css'), 'utf8')
    const surfaces = [...css.matchAll(/--wh-surface: (#\w+);/g)].map((match) => match[1])
    expect(surfaces).toEqual([THEME_COLORS.light, THEME_COLORS.dark])
  })

  it('names the manifest of its language', async () => {
    const wrapper = await mountSuspended(Page)
    const manifests = () =>
      [...document.head.querySelectorAll('link[rel="manifest"]')].map((link) =>
        link.getAttribute('href')
      )
    await vi.waitFor(() => expect(manifests()).toEqual(['/manifest.en.webmanifest']))
    await useNuxtApp().$i18n.setLocale('pl')
    await vi.waitFor(() => expect(manifests()).toEqual(['/manifest.pl.webmanifest']))
    wrapper.unmount()
  })
})
