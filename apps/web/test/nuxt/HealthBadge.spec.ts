import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { HealthResponse } from '@weatherhub/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearNuxtData, createError, useNuxtApp } from '#imports'
import HealthBadge from '~/components/HealthBadge.vue'

const health = (status: HealthResponse['status'], db: HealthResponse['db']): HealthResponse => ({
  status,
  db,
  version: '0.1.0',
  time: '2026-12-15T12:00:00.000Z'
})

describe('HealthBadge', () => {
  afterEach(async () => {
    clearNuxtData()
    await useNuxtApp().$i18n.setLocale('en')
  })

  it('speaks the page language', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    registerEndpoint('/api/health', () => health('ok', 'up'))

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API działa'))
    wrapper.unmount()
  })

  it('reports a working API', async () => {
    registerEndpoint('/api/health', () => health('ok', 'up'))

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API is up'))
    wrapper.unmount()
  })

  it('shows the pending state until the health check answers', async () => {
    let answer!: () => void
    registerEndpoint(
      '/api/health',
      () => new Promise<HealthResponse>((resolve) => (answer = () => resolve(health('ok', 'up'))))
    )

    const wrapper = await mountSuspended(HealthBadge)

    expect(wrapper.text()).toContain('Checking the API…')
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
    answer()
    await vi.waitFor(() => expect(wrapper.text()).toContain('API is up'))
    wrapper.unmount()
  })

  it('reports an unavailable API when /api answers 200 with the HTML fallback', async () => {
    // A broken /api proxy on the static host serves 200.html instead of JSON.
    registerEndpoint('/api/health', () => '<!DOCTYPE html><html><body>WeatherHub</body></html>')

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API unavailable'))
    wrapper.unmount()
  })

  it('reports an unavailable API when the health check answers 503', async () => {
    registerEndpoint('/api/health', () => {
      throw createError({ statusCode: 503, data: health('degraded', 'down') })
    })

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API unavailable'))
    wrapper.unmount()
  })
})
