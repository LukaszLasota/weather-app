import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import DefaultLayout from '~/layouts/default.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('UiDialog', () => {
  it('does not move the page behind it: the room of the scrollbar stays there', async () => {
    // A scrollbar 15 px wide.
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(window.innerWidth - 15)
    const Page = defineComponent({
      setup: () => () =>
        h(DefaultLayout, null, () =>
          h(UiDialog, { modelValue: true, title: 'Title', close: 'Close' }, () => 'Text')
        )
    })
    const wrapper = await mountSuspended(Page, { route: '/pl', attachTo: document.body })
    await vi.waitFor(() => expect(document.body.style.overflow).toBe('hidden'))
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.body.style.paddingRight).toBe('')
    wrapper.unmount()
    vi.restoreAllMocks()
  })
})
