import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { setup, $fetch } from '@nuxt/test-utils/e2e'

describe('module', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../../playground', import.meta.url)),
    browser: false,
  })

  // Skipped until Task 17 creates the playground app this depends on.
  it.skip('renders the playground index without error', async () => {
    const html = await $fetch('/')
    expect(html).toContain('<html')
  })
})
