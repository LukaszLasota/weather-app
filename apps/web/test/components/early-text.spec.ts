import { mountSuspended } from '@nuxt/test-utils/runtime'
import { expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useEarlyText } from '~/composables/useEarlyText'

it('text typed before the page came alive stays', async () => {
  const typed = document.body.appendChild(document.createElement('input'))
  typed.id = 'early'
  typed.value = 'Krak'
  const text = ref('')
  const kept = ref('from the model')
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        useEarlyText('early', text)
        useEarlyText('early', kept)
        useEarlyText('missing', kept)
        return () => h('p')
      }
    })
  )
  expect(text.value).toBe('Krak')
  expect(kept.value).toBe('from the model')
  wrapper.unmount()
})
