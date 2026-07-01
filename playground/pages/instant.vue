<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Instant</h1>
    <p>This route opts out of Unveil transitions (no cover).</p>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ unveil: false })
</script>
