<template>
  <div :ref="setRoot" class="seamless-overlay">
    <slot :register="register" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { useSeamlessSingleton } from '../state.client'

const { overlay } = useSeamlessSingleton()

/** Function ref on the root — fires reliably even under the .client wrapper, unlike a string template ref. */
function setRoot(el: Element | ComponentPublicInstance | null) {
  overlay.el = (el as HTMLElement | null)
}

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
