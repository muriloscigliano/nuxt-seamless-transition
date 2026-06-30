<template>
  <div ref="root" class="seamless-overlay">
    <slot :register="register" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useSeamlessSingleton } from '../state.client'

const { overlay } = useSeamlessSingleton()
const root = ref<HTMLElement | null>(null)

/** Collect a named ref. Repeated names accumulate into an array (e.g. multiple panels). */
function register(name: string, el: HTMLElement | null) {
  if (!el) return
  const existing = overlay.refs[name]
  if (existing === undefined) {
    overlay.refs[name] = el
  } else if (Array.isArray(existing)) {
    if (!existing.includes(el)) existing.push(el)
  } else if (existing !== el) {
    overlay.refs[name] = [existing, el]
  }
}

onMounted(() => { overlay.el = root.value })
onBeforeUnmount(() => { overlay.el = null; overlay.refs = {} })
</script>

<style>
.seamless-overlay {
  position: fixed;
  inset: 0;
  z-index: 5000;
  pointer-events: none;
}
</style>
