import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'node_modules', 'public/mockServiceWorker.js']),

  // Front end.
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      // In the installed version, `configs.flat.recommended` (what this file
      // used to reference) no longer exists, and `configs.recommended` is still
      // the legacy eslintrc shape. `recommended-latest` is the flat one. Getting
      // this wrong made `npm run lint` throw before it checked a single file.
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },

  // Components that intentionally export a `cva` variants object alongside the
  // component itself — the shadcn/ui convention. That only costs a full reload
  // instead of a hot swap during development, which is not worth splitting
  // every primitive into two files to avoid.
  {
    files: [
      'src/components/ui/**/*.tsx',
      'src/components/shared/SeverityBadge.tsx',
    ],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },

  // Backend. Previously unlinted entirely: the only `files` entry matched
  // `.ts`/`.tsx`, so no server file was ever checked.
  {
    files: ['server/**/*.js', 'server.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_|^next$', varsIgnorePattern: '^_' }],
    },
  },

  // Tests.
  {
    files: ['server/__tests__/**/*.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
])
