import { defineVitestConfig } from '@nuxt/test-utils/config'

export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    // Mounting the whole layout and running axe takes seconds under coverage.
    testTimeout: 15_000,
    // Not UTC: times of a place must not depend on the browser's time zone.
    env: { TZ: 'America/New_York' },
    coverage: {
      include: ['app/**'],
      thresholds: {
        'app/utils/**': { lines: 80 },
        'app/composables/**': { lines: 80 },
        'app/stores/**': { lines: 80 }
      }
    }
  }
})
