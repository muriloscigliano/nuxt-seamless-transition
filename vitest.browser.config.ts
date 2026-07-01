import { defineConfig } from 'vitest/config'

// Browser (Playwright e2e) tests live in `test/browser/*.spec.ts` and are kept
// OUT of the default `npm run test` run (which globs `*.test.ts` only) so that a
// machine without a downloaded chromium never fails the main suite. Run these
// explicitly with `npm run test:browser`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/browser/**/*.spec.ts'],
    // Booting a Nuxt server + browser is slower than a unit test.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
})
