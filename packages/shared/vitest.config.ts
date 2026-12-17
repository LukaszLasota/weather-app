import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    coverage: {
      // Count files no test loads too, not only the tested ones.
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      thresholds: { lines: 80 }
    }
  }
})
