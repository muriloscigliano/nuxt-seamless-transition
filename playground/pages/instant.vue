<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Instant</h1>
    <p>This route opts out of seamless transitions (no cover).</p>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ seamless: false })
</script>
