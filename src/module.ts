import { defineNuxtModule, createResolver } from '@nuxt/kit'

export interface ModuleOptions {}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-seamless-transition',
    configKey: 'seamlessTransition',
    compatibility: { nuxt: '>=3.0.0' },
  },
  defaults: {},
  setup(_options, _nuxt) {
    const { resolve } = createResolver(import.meta.url)
    void resolve
  },
})
