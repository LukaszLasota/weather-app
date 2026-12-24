import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useNuxtApp } from '#imports'
import { usePersisted, usePersistedRef } from './usePersistedRef'

const KEY = 'weatherhub:test:v1'
const isCount = (value: unknown): value is { count: number } =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { count?: unknown }).count === 'number'

/** The ref inside its own effect scope, so its storage listener goes away with it. */
function create() {
  const scope = effectScope()
  const state = scope.run(() => usePersistedRef(KEY, { count: 0 }, isCount))!
  return { state, stop: () => scope.stop() }
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('usePersistedRef', () => {
  it('reads a stored value of the right shape', () => {
    localStorage.setItem(KEY, '{"count":3}')
    const { state, stop } = create()
    expect(state.value).toEqual({ count: 3 })
    stop()
  })

  it.each(['{"count":"3"}', '[]', 'not json', 'null'])('falls back for %s', (raw) => {
    localStorage.setItem(KEY, raw)
    const { state, stop } = create()
    expect(state.value).toEqual({ count: 0 })
    stop()
  })

  it('falls back when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { state, stop } = create()
    expect(state.value).toEqual({ count: 0 })
    stop()
  })

  it('saves changes, also nested ones', async () => {
    const { state, stop } = create()
    state.value = { count: 1 }
    await nextTick()
    expect(localStorage.getItem(KEY)).toBe('{"count":1}')
    state.value.count = 2
    await nextTick()
    expect(localStorage.getItem(KEY)).toBe('{"count":2}')
    stop()
  })

  it('keeps working when storage is full', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const { state, stop } = create()
    state.value = { count: 5 }
    await nextTick()
    expect(state.value).toEqual({ count: 5 })
    stop()
  })

  it('follows changes from other tabs, and only for its key', () => {
    const { state, stop } = create()
    const elsewhere = (key: string, newValue: string) => {
      localStorage.setItem(key, newValue)
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
    }
    elsewhere(KEY, '{"count":7}')
    expect(state.value).toEqual({ count: 7 })
    elsewhere('other', '{"count":9}')
    expect(state.value).toEqual({ count: 7 })
    elsewhere(KEY, 'broken')
    expect(state.value).toEqual({ count: 0 })
    elsewhere(KEY, '{"count":8}')
    expect(state.value).toEqual({ count: 8 })
    // Another tab cleared all storage.
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
    expect(state.value).toEqual({ count: 0 })
    stop()
  })

  it('a late event does not bring back what this tab has changed since', () => {
    const { state, stop } = create()
    // Another tab wrote 7; this one changed it to 8 before the event came.
    state.value = { count: 8 }
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: '{"count":7}' }))
    expect(state.value).toEqual({ count: 8 })
    stop()
  })

  it('waits for hydration to end before reading', async () => {
    localStorage.setItem(KEY, '{"count":6}')
    const nuxtApp = useNuxtApp()
    nuxtApp.isHydrating = true
    try {
      const { state, stop } = create()
      expect(state.value).toEqual({ count: 0 })
      await nuxtApp.callHook('app:suspense:resolve')
      expect(state.value).toEqual({ count: 6 })
      stop()
    } finally {
      nuxtApp.isHydrating = false
    }
  })

  it('stops listening when its scope ends', () => {
    const { state, stop } = create()
    stop()
    localStorage.setItem(KEY, '{"count":4}')
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: '{"count":4}' }))
    expect(state.value).toEqual({ count: 0 })
  })
})

describe('usePersisted', () => {
  function createWithReread() {
    const scope = effectScope()
    const kept = scope.run(() => usePersisted(KEY, { count: 0 }, isCount))!
    return { ...kept, stop: () => scope.stop() }
  }

  it('reads again what another tab wrote, before its event comes', () => {
    const { state, reread, stop } = createWithReread()
    localStorage.setItem(KEY, '{"count":5}')
    expect(state.value).toEqual({ count: 0 })
    reread()
    expect(state.value).toEqual({ count: 5 })
    stop()
  })

  it('keeps its own value when the storage is full: what is there is older', () => {
    localStorage.setItem(KEY, '{"count":1}')
    const { state, reread, stop } = createWithReread()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    state.value = { count: 2 }
    reread()
    expect(state.value).toEqual({ count: 2 })
    stop()
  })

  it('reads again when "back" shows a frozen page, which got no events', () => {
    const { state, stop } = createWithReread()
    localStorage.setItem(KEY, '{"count":5}')
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }))
    expect(state.value).toEqual({ count: 0 })
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    expect(state.value).toEqual({ count: 5 })
    stop()
  })
})
