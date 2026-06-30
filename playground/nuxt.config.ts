export default defineNuxtConfig({
  modules: ['../src/module'],
  seamlessTransition: {
    readyTimeout: 400,
    lenis: false,
  },
  devtools: { enabled: false },
})
