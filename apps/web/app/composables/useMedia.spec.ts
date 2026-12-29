import { afterEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useMedia } from './useMedia'

afterEach(() => vi.unstubAllGlobals())

it('follows a media query until its component is gone', () => {
  const list = Object.assign(new EventTarget(), { matches: true })
  const matchMedia = vi.fn(() => list)
  vi.stubGlobal('matchMedia', matchMedia)
  const change = (matches: boolean) =>
    list.dispatchEvent(Object.assign(new Event('change'), { matches }))

  const scope = effectScope()
  const wide = scope.run(() => useMedia('(min-width: 64rem)'))!
  expect(matchMedia).toHaveBeenCalledWith('(min-width: 64rem)')
  expect(wide.value).toBe(true)
  change(false)
  expect(wide.value).toBe(false)
  scope.stop()
  change(true)
  expect(wide.value).toBe(false)
})

it('takes no for an answer where nobody can tell', () => {
  vi.stubGlobal('matchMedia', undefined)
  expect(effectScope().run(() => useMedia('print'))!.value).toBe(false)
})
