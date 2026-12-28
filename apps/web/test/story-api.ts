import type { Decorator } from '@storybook/vue3-vite'
import { onBeforeUnmount } from 'vue'

/** What the API answers in a story, by the path after /api; undefined: it never does. */
export type StoryApi = Record<string, () => unknown>

/** A fixture moved in time, so that its day `from` is today. */
export function asOfToday<T>(fixture: T, from: string): T {
  const days = Math.floor(Date.now() / 86_400_000) - Date.parse(from) / 86_400_000
  const moved = (date: string) =>
    new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
  return JSON.parse(JSON.stringify(fixture).replace(/\d{4}-\d\d-\d\d/g, moved)) as T
}

/** Puts these answers in place of the API while a story is shown: Storybook has none. */
export const withApi =
  (answers: StoryApi, before: () => void = () => {}): Decorator =>
  (story) => ({
    components: { story: story() },
    setup() {
      const real = window.fetch
      window.fetch = async (input, init) => {
        const address = input instanceof Request ? input.url : String(input)
        const { pathname } = new URL(address, location.href)
        if (!pathname.startsWith('/api/')) return real(input, init)
        const body = answers[pathname.slice(5)]?.()
        if (body === undefined) return new Promise<Response>(() => {})
        return body instanceof Response ? body : Response.json(body)
      }
      onBeforeUnmount(() => (window.fetch = real))
      before()
    },
    template: '<story />'
  })
