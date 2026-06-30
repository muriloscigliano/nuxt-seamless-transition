<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Project: {{ $route.params.slug }}</h1>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'project' } })
</script>
