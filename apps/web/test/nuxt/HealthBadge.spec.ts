import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { HealthResponse } from '@weatherhub/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearNuxtData, createError } from '#imports'
import HealthBadge from '~/components/HealthBadge.vue'

const health = (status: HealthResponse['status'], db: HealthResponse['db']): HealthResponse => ({
  status,
  db,
  version: '0.1.0',
  time: '2026-12-15T12:00:00.000Z'
})

describe('HealthBadge', () => {
  afterEach(() => clearNuxtData())

  it('reports a working API', async () => {
    registerEndpoint('/api/health', () => health('ok', 'up'))

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API działa'))
    wrapper.unmount()
  })

  it('reports an unavailable API when the health check answers 503', async () => {
    registerEndpoint('/api/health', () => {
      throw createError({ statusCode: 503, data: health('degraded', 'down') })
    })

    const wrapper = await mountSuspended(HealthBadge)

    await vi.waitFor(() => expect(wrapper.text()).toContain('API niedostępne'))
    wrapper.unmount()
  })
})
