import type { RouterConfig } from '@nuxt/schema'

/**
 * Resolve scroll-to-top immediately so the jump happens WHILE the overlay covers
 * the screen — not after the transition (Nuxt's default), which is the wrong order.
 */
export default <RouterConfig>{
  scrollBehavior(to, _from, savedPosition) {
    if (to.hash) return { el: to.hash, top: 0 }
    return savedPosition ?? { left: 0, top: 0 }
  },
}
