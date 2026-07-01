<template>
  <div>
    <nav style="position:fixed;top:0;z-index:10;display:flex;gap:1rem;padding:1rem">
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/gallery">Gallery</NuxtLink>
    </nav>
    <main id="main-content"><slot /></main>

    <SeamlessOverlay v-slot="{ register }">
      <div :ref="(el) => register('shape', el)" class="shape-cover" />
    </SeamlessOverlay>
  </div>
</template>

<style>
.shape-cover {
  position: fixed;
  inset: 0;
  background: #111;
  /* start fully revealed (hidden): a circle of radius 0 */
  clip-path: circle(0% at 50% 50%);
}
</style>
