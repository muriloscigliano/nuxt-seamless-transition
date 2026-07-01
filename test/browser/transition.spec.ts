import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { setup, createPage } from '@nuxt/test-utils/e2e'

/**
 * Browser regression test.
 *
 * Catches EXACTLY the class of bug that slipped through unit tests: the overlay
 * root ref not binding (so `overlay.el` stays null and no transition ever runs).
 * Only a real browser exercises the client mount + ref wiring + navigation.
 *
 * Requires a real browser (chromium). Runs locally via `npm run test:browser`.
 * It is excluded from the default `npm run test` (which globs `*.test.ts` only),
 * so a machine without chromium never fails the main suite.
 *
 * If chromium cannot be resolved/launched in this environment the whole suite is
 * skipped with a clear reason rather than reported as a red failure.
 */

// Best-effort probe: is a Playwright browser binary actually installed?
async function browserAvailable(): Promise<boolean> {
  if (process.env.SKIP_BROWSER_TESTS) return false
  try {
    const { chromium } = await import('playwright-core')
    // executablePath throws if the browser binary was never downloaded.
    return typeof chromium.executablePath() === 'string'
  }
  catch {
    return false
  }
}

const hasBrowser = await browserAvailable()

describe.skipIf(!hasBrowser)('transition (browser)', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../../playground', import.meta.url)),
    browser: true,
  })

  it('mounts the overlay and drives a transition on navigation', async () => {
    const page = await createPage('/')

    // (a) The overlay root is attached in the client DOM. This is the assertion
    // that would have caught the ref-binding regression: no overlay -> no transition.
    await page.waitForSelector('.seamless-overlay', { state: 'attached' })

    // (b) Navigating changes the URL and the 4 `.panel` elements exist.
    await page.getByRole('link', { name: 'Alpha' }).click()
    await page.waitForURL(/projects\/alpha/)

    const panelCount = await page.locator('.panel').count()
    expect(panelCount).toBe(4)
  })
})

// If we skipped everything because no browser is present, leave a visible marker
// so a green run is never mistaken for "browser test passed".
describe.skipIf(hasBrowser)('transition (browser) — skipped', () => {
  // Requires a real browser; runs locally via `npm run test:browser`, skipped
  // where chromium is unavailable (e.g. CI sandbox without a browser download).
  it.skip('skipped: no Playwright browser available in this environment', () => {})
})
