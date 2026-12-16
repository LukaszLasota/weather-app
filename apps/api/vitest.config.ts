import swc from 'unplugin-swc'
import { defineConfig } from 'vitest/config'

// esbuild cannot emit decorator metadata, which NestJS dependency injection
// needs; SWC compiles the TypeScript instead.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'] }
      },
      {
        // Needs a running database: DATABASE_URL (DDEV, or the CI service).
        extends: true,
        test: { name: 'int', include: ['src/**/*.int-spec.ts'] }
      }
    ]
  }
})
