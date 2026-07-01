<template>
  <div>
    <nav style="position:fixed;top:0;z-index:10;display:flex;gap:1rem;padding:1rem">
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/projects/alpha">Alpha</NuxtLink>
      <NuxtLink to="/projects/beta">Beta</NuxtLink>
      <NuxtLink to="/instant">Instant</NuxtLink>
      <NuxtLink to="/gallery">Gallery</NuxtLink>
    </nav>
    <main id="main-content"><slot /></main>

    <SeamlessOverlay v-slot="{ register }">
      <div
        v-for="i in 4"
        :key="i"
        :ref="(el) => register('panels', el)"
        class="panel"
        :style="{ left: `${(i - 1) * 25}%` }"
      />
    </SeamlessOverlay>
  </div>
</template>

<style>
.panel {
  position: fixed;
  top: 0;
  width: 25%;
  height: 100%;
  background: #d51e33;
  transform: translateY(100%);
}
</style>
