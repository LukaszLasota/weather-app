import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, expect, it, vi } from 'vitest'
import { defineAsyncComponent, defineComponent, h } from 'vue'
import MapBox from '~/components/map/MapBox.vue'

afterEach(() => vi.restoreAllMocks())

const inBox = (part: Parameters<typeof h>[0]) => {
  const wrong: unknown[] = []
  const missing = vi.fn()
  const page = defineComponent({
    errorCaptured: (error) => (wrong.push(error), false),
    render: () => h(MapBox, { onMissing: missing }, () => h(part as never))
  })
  return { page, wrong, missing }
}

it('the page goes on when the code of a part cannot be had', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { page, wrong, missing } = inBox(
    defineAsyncComponent({
      loader: () => Promise.reject(new TypeError('Failed to fetch')),
      suspensible: false
    })
  )
  const wrapper = await mountSuspended(page)
  await vi.waitFor(() => expect(missing).toHaveBeenCalledOnce())
  expect(wrong).toEqual([])
  wrapper.unmount()
})

it('an error of the part itself is not taken for that', async () => {
  const broken = new Error('broken')
  const { page, wrong, missing } = inBox(
    defineComponent({
      setup() {
        throw broken
      }
    })
  )
  const wrapper = await mountSuspended(page)
  expect(wrong).toEqual([broken])
  expect(missing).not.toHaveBeenCalled()
  wrapper.unmount()
})
