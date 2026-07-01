import { defineNuxtModule, createResolver, addPlugin, addImportsDir, addComponent, addTypeTemplate } from '@nuxt/kit'
import { defu } from 'defu'

export interface ModuleOptions {
  enabled: boolean
  readyTimeout: number
  scrollUnderCover: boolean
  lenis: boolean
  respectReducedMotion: boolean
  paintStrictness: 'double-raf' | 'raf-timeout'
  /** CSS selector for the element wrapping <NuxtPage>. Exposed to hooks as ctx.from/ctx.to. */
  contentSelector: string
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-seamless-transition',
    configKey: 'seamlessTransition',
    compatibility: { nuxt: '>=3.0.0' },
  },
  defaults: {
    enabled: true,
    readyTimeout: 400,
    scrollUnderCover: true,
    lenis: true,
    respectReducedMotion: true,
    paintStrictness: 'double-raf',
    contentSelector: '#main-content',
  },
  setup(options, nuxt) {
    if (!options.enabled) return
    const { resolve } = createResolver(import.meta.url)

    // We own transitions — disable Nuxt's native ones.
    nuxt.options.app.pageTransition = false
    nuxt.options.app.layoutTransition = false

    // Publish config to the runtime (must be JSON-serializable).
    nuxt.options.runtimeConfig.public.seamlessTransition = defu(
      (nuxt.options.runtimeConfig.public as any).seamlessTransition,
      {
        readyTimeout: options.readyTimeout,
        scrollUnderCover: options.scrollUnderCover,
        lenis: options.lenis,
        respectReducedMotion: options.respectReducedMotion,
        paintStrictness: options.paintStrictness,
        contentSelector: options.contentSelector,
      },
    )

    addTypeTemplate({
      filename: 'types/seamless-transition.d.ts',
      getContents: () => `
declare module '@nuxt/schema' {
  interface PublicRuntimeConfig {
    seamlessTransition: {
      readyTimeout: number
      scrollUnderCover: boolean
      lenis: boolean
      respectReducedMotion: boolean
      paintStrictness: 'double-raf' | 'raf-timeout'
      contentSelector: string
    }
  }
}
export {}`,
    })

    addImportsDir(resolve('./runtime/composables'))

    addComponent({
      name: 'SeamlessOverlay',
      filePath: resolve('./runtime/components/SeamlessOverlay.client.vue'),
      mode: 'client',
    })

    addPlugin({ src: resolve('./runtime/plugin.client'), mode: 'client' })

    if (options.scrollUnderCover) {
      nuxt.hook('pages:routerOptions', ({ files }) => {
        files.push({ path: resolve('./runtime/app/router.options'), optional: true })
      })
    }
  },
})
