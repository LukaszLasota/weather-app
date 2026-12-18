import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import SavePlaceButton from '~/components/place/SavePlaceButton.vue'

describe('SavePlaceButton', () => {
  it('names the state and asks the page to change it', async () => {
    const wrapper = await mountSuspended(SavePlaceButton, { props: { saved: false } })
    expect(wrapper.text()).toBe('Add to my places')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('toggle')).toHaveLength(1)
    await wrapper.setProps({ saved: true })
    expect(wrapper.text()).toBe('In my places')
  })
})
