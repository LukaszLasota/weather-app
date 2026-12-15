import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Root config for Node packages and scripts. ESLint 10 looks up the nearest
// config per file, so apps with their own eslint.config.mjs (apps/web) use theirs.
export default defineConfig([
  globalIgnores(['**/dist/', '**/coverage/', '**/.nuxt/', '**/.output/']),
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node }
  },
  {
    files: ['**/*.{ts,mts,cts}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
    }
  }
])
