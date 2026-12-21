import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import UiAlert from '~/components/ui/UiAlert.vue'
import UiCard from '~/components/ui/UiCard.vue'
import UiIconButton from '~/components/ui/UiIconButton.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'

describe('Ui components', () => {
  it('UiAlert interrupts only for errors', async () => {
    for (const [tone, role] of [
      ['info', 'status'],
      ['warning', 'status'],
      ['error', 'alert']
    ] as const) {
      const wrapper = await mountSuspended(UiAlert, {
        props: { tone },
        slots: { default: () => 'x' }
      })
      expect(wrapper.attributes('role'), tone).toBe(role)
    }
    const urgent = await mountSuspended(UiAlert, {
      props: { tone: 'warning', urgent: true },
      slots: { default: () => 'x' }
    })
    expect(urgent.attributes('role')).toBe('alert')
  })

  it('UiIconButton is named by its label and is a toggle only when pressed is given', async () => {
    const plain = await mountSuspended(UiIconButton, { props: { label: 'Zamknij' } })
    expect(plain.attributes('aria-label')).toBe('Zamknij')
    expect(plain.attributes('aria-pressed')).toBeUndefined()
    expect(plain.attributes('type')).toBe('button')
    const toggle = await mountSuspended(UiIconButton, {
      props: { label: 'Tryb ciemny', pressed: false }
    })
    expect(toggle.attributes('aria-pressed')).toBe('false')
  })

  it('UiCard is a section named by its heading, h2 unless told otherwise', async () => {
    const card = await mountSuspended(UiCard, {
      slots: { title: () => 'Teraz', default: () => 'x' }
    })
    const heading = card.get('h2')
    expect(card.attributes('aria-labelledby')).toBe(heading.attributes('id'))
    const nested = await mountSuspended(UiCard, {
      props: { headingLevel: 3 },
      slots: { title: () => 'Słońce' }
    })
    expect(nested.find('h3').exists()).toBe(true)
    const untitled = await mountSuspended(UiCard, { slots: { default: () => 'x' } })
    expect(untitled.attributes('aria-labelledby')).toBeUndefined()
  })

  it('UiSkeleton is hidden from screen readers', async () => {
    const skeleton = await mountSuspended(UiSkeleton, { attrs: { class: 'h-lh w-16' } })
    expect(skeleton.attributes('aria-hidden')).toBe('true')
    expect(skeleton.classes()).toEqual(
      expect.arrayContaining(['bg-skeleton', 'rounded-md', 'h-lh', 'w-16'])
    )
    const round = await mountSuspended(UiSkeleton, { props: { round: true } })
    expect(round.classes()).toContain('rounded-full')
    expect(round.classes()).not.toContain('rounded-md')
  })
})
