import type { Page } from '@playwright/test'

/** The map's background comes from another service: here it is empty. */
export const noBackground = (page: Page) =>
  page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
  )
