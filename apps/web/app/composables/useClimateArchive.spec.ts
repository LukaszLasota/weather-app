import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { archiveFixture } from '../../test/climate-archive-fixture'
import { apiGet } from '../utils/api'
import { useClimateArchive } from './useClimateArchive'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))
const fetchMock = vi.mocked(apiGet)
afterEach(() => void fetchMock.mockReset())

function setup(first: number | null = 3094802, options?: { refresh: boolean }) {
  const id = ref(first)
  let result!: ReturnType<typeof useClimateArchive>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useClimateArchive(() => id.value, options)
        return () => h('div')
      }
    })
  )
  return { id, wrapper, ...result }
}

describe('useClimateArchive', () => {
  it('asks once for the city and gives its archive', async () => {
    fetchMock.mockResolvedValue(archiveFixture())
    const { archive, status } = setup()
    expect(status.value).toBe('loading')
    await flushPromises()
    expect(status.value).toBe('ready')
    expect(archive.value?.status).toBe('ready')
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/climate/archive/3094802'])
  })

  it('drops the answer for a city left meanwhile', async () => {
    let answerFirst!: (body: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
    fetchMock.mockResolvedValueOnce({ status: 'pending', years: 5, of: 86 })
    const { id, archive } = setup()
    id.value = 756135
    await flushPromises()
    answerFirst(archiveFixture())
    await flushPromises()
    expect(archive.value).toEqual({ status: 'pending', years: 5, of: 86 })
  })

  it('says why there is none, and asks again when told to', async () => {
    fetchMock.mockResolvedValueOnce('<!doctype html>')
    fetchMock.mockResolvedValueOnce(archiveFixture())
    const { status, failure, retry } = setup()
    await flushPromises()
    expect([status.value, failure.value?.kind]).toEqual(['error', 'unknown'])
    retry()
    await flushPromises()
    expect([status.value, failure.value]).toEqual(['ready', null])
  })

  it('asks again now and then on a page left open, when told to', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValue({ status: 'pending', years: 5, of: 86 })
    const [once, open] = [setup(), setup(3094802, { refresh: true })]
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    fetchMock.mockResolvedValue(archiveFixture())
    await vi.advanceTimersByTimeAsync(3_630_000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect([once.archive.value?.status, open.archive.value?.status]).toEqual(['pending', 'ready'])
    once.wrapper.unmount()
    open.wrapper.unmount()
    vi.useRealTimers()
  })

  it('asks for nothing without a city', async () => {
    setup(null)
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
