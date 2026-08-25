import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      // `src/state/**` added 2026-08-23 on the owner's decision, after five sub-projects were
      // barred from touching this file and the question kept being deferred. All six stores have
      // had their own *.test.ts all along — what was missing was COLLECTION, so their numbers
      // were invisible rather than absent. No threshold is attached: only `src/domain/**` is
      // gated at 100%, and the rest of this list is reported, not enforced.
      //
      // This is an allowlist of 6 directories out of 19 under src/. The other 13 — calendar,
      // capture, digest, insights, map, profile, search, sections, settings, sw, tasks, test,
      // timeline — are still uncollected. That is a separate decision nobody has taken.
      include: [
        'src/domain/**', 'src/data/**', 'src/design/**', 'src/ui/**', 'src/shell/**',
        'src/state/**',
      ],
      thresholds: { 'src/domain/**': { branches: 100, functions: 100, lines: 100, statements: 100 } },
    },
  },
})
