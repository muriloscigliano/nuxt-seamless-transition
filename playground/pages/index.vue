<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Home</h1>
    <p>transition stage: {{ stage }}</p>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'home' } })

const { stage } = useSeamlessTransition()
</script>
