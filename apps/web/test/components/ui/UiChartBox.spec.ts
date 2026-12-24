import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import UiChartBox from '~/components/ui/UiChartBox.vue'

describe('UiChartBox', () => {
  let report: (isIntersecting: boolean) => void
  let margin: string | undefined
  const disconnect = vi.fn()

  beforeEach(() => {
    disconnect.mockClear()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(
          callback: (entries: { isIntersecting: boolean }[]) => void,
          options: { rootMargin?: string }
        ) {
          report = (isIntersecting) => callback([{ isIntersecting }])
          margin = options.rootMargin
        }
        observe() {}
        disconnect = disconnect
      }
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  const open = (description: string | null) =>
    mountSuspended(UiChartBox, {
      props: { description },
      slots: { default: () => 'the chart' }
    })

  it('brings the chart when the visitor gets near it, and says what it shows until then', async () => {
    const box = await open('From 5 to 9 °C')
    expect(margin).toBe('300px 0px')
    report(false)
    await nextTick()
    expect(box.text()).toBe('')
    expect(box.get('[role="img"]').attributes('aria-label')).toBe('From 5 to 9 °C')
    report(true)
    await nextTick()
    expect(box.text()).toBe('the chart')
    // The chart says it itself now.
    expect(box.find('[role], [aria-label]').exists()).toBe(false)
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('stays an empty place without data', async () => {
    const box = await open(null)
    report(true)
    await nextTick()
    expect(box.text()).toBe('')
    expect(box.find('[role]').exists()).toBe(false)
    await box.setProps({ description: 'From 5 to 9 °C' })
    expect(box.text()).toBe('the chart')
  })

  it('shows the chart at once in a browser that cannot tell', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    // @ts-expect-error: as in a browser without it
    delete window.IntersectionObserver
    const box = await open('From 5 to 9 °C')
    await nextTick()
    expect(box.text()).toBe('the chart')
  })
})
