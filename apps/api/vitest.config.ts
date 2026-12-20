import swc from 'unplugin-swc'
import { defineConfig } from 'vitest/config'

// esbuild cannot emit decorator metadata, which NestJS dependency injection
// needs; SWC compiles the TypeScript instead.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    // Count files no test loads (modules), not only the tested ones. The two
    // entry points only wire tested parts to the process.
    // The 80% line threshold is on test:coverage:all only (unit + int): in a
    // unit-only run, code that only the database tests reach counts as uncovered.
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/migrate.ts', 'src/geonames-import.ts']
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'] }
      },
      {
        // Needs a running database: TEST_DATABASE_URL (DDEV, or the CI service).
        // One file at a time: the files share the test database's tables.
        extends: true,
        test: { name: 'int', include: ['src/**/*.int-spec.ts'], fileParallelism: false }
      }
    ]
  }
})
