export default defineNuxtConfig({
  modules: ['../src/module'],
  unveil: {
    readyTimeout: 400,
    lenis: false,
  },
  devtools: { enabled: false },
})
