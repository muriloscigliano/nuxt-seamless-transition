# Seamless Page Transitions — Nuxt Module Design Spec

**Date:** 2026-06-30
**Status:** Approved design, pending implementation plan
**Working title:** `nuxt-seamless-transition` (final name TBD)

---

## 1. Vision & Identity

> **The orchestration engine Barba.js would be if it were built for Nuxt.**

A distributable Nuxt 3/4 module that solves the timing problems Nuxt makes hard for seamless page transitions, while leaving **100% of the visual** to the developer. The target user is an **Awwwards-tier creative developer** who wants a blank canvas with the hard part solved — not presets, not guardrails.

Vue Router already owns navigation, route resolution, prefetching, and component mount/unmount. This module owns only **timing and orchestration** — the thing Barba can't do correctly inside Nuxt:

- Cover the screen *before* the route swaps.
- Reveal the new page *only after* it is actually mounted and painted (no pop-in / flash).
- Scroll-to-top while covered (never visible to the user).
- Pause/resume smooth scroll (Lenis) across the transition.
- Honor `prefers-reduced-motion` safely (SSR-correct).
- Survive cancelled / aborted / redirected / back-forward navigations without getting stuck.

**Explicit non-goal:** a preset/visual library. We ship demo transitions in the playground only. The product is the **API and the orchestration**, not the pixels.

### Design DNA borrowed from Barba.js
- **Transition object** — `{ name, from, to, sync, leave(ctx), enter(ctx) }`. 90% case is just `{ leave(){}, enter(){} }` (progressive disclosure).
- **Promise-return contract** — return a GSAP timeline / promise (or call `done()`); the engine awaits it. No explicit "transition complete" call.
- **Rule-based resolution** — `from`/`to`/`custom` matching with deterministic specificity scoring, so per-route art direction needs no `if/else` switch.
- **Global hooks** — cross-cutting concerns (scroll reset, analytics) registered once.
- **`sync` mode** — old + new page coexist for crossfades/slides.

### What Nuxt obviates (deliberately NOT built)
HTML fetching, container swapping, prefetch, link interception, popstate handling — all owned by Vue Router / `<NuxtLink>`. Barba's #1 pain point (manual cleanup / memory leaks) disappears because Vue's `onUnmounted` / `onScopeDispose` handle teardown.

---

## 2. Architecture

The system is split into a **framework-agnostic core** and a **Nuxt adapter**. This is the central decision that makes it future-proof: when Nuxt 5/6 renames hooks, we swap the adapter, not the engine. The core is unit-testable in isolation and could power an Astro/SPA adapter later.

```
seamless-core/                    ← PURE TypeScript. Zero Vue/Nuxt/GSAP-DOM imports.
  registry.ts                     ← transition registry (add / list)
  resolver.ts                     ← from/to/custom matching + specificity scoring
  lifecycle.ts                    ← state machine + promise-gated leave/enter sequence
  state.ts                        ← plain state object (status, from, to, readyCount, config)
  types.ts                        ← TransitionObject, TransitionContext, Config, etc.

nuxt-module/
  src/module.ts                   ← defineNuxtModule: wires runtime, sets pageTransition:false,
                                     injects runtimeConfig.public, emits type templates
  src/runtime/
    plugin.client.ts              ← THE ADAPTER. Maps Nuxt/Vue Router events onto the core.
    state.client.ts               ← Vue reactive() wrapper around core state (self-contained store)
    composables/
      definePageTransition.ts     ← register a transition (Barba "init" feel)
      useSeamlessTransition.ts    ← global hooks, reactive status, markTransitionReady()
    components/
      SeamlessOverlay.vue         ← developer-owned overlay DOM (default slot) + provides ctx
    app/router.options.ts         ← scroll-under-cover scrollBehavior override

playground/                       ← real Nuxt app; demo transitions: fade, curtain, slide(sync), SVG
test/                             ← vitest: core (pure unit) + adapter (@nuxt/test-utils)
```

### State management decision
**Self-contained reactive store. No Pinia.** The core holds a plain state object; the adapter wraps it in Vue `reactive()`. Rationale: a transition engine must not dictate the consumer's state library; ~5 fields of state don't justify a peer dependency; avoids the "two Pinia instances → broken SSR state" gotcha; keeps the core framework-agnostic. **GSAP is the sole peer dependency.** Optional `__SEAMLESS_DEBUG__` window hook replaces Pinia devtools if ever needed.

---

## 3. The Lifecycle (the heart)

The exact sequence for one client navigation, mapped onto **verified** Nuxt/Vue Router timing:

```
USER CLICKS <NuxtLink>
  │
  ▼  router.beforeResolve(to, from)          ← runs BEFORE DOM swap (step 8 of 11)
  │     • kill any in-flight timeline (.kill())
  │     • resolve transition via from/to rules
  │     • status: IDLE → LEAVING; pause Lenis
  │     • await leave(ctx)  ← COVER animation; engine awaits returned promise/timeline
  │     • status: LEAVING → FETCHING
  │     • (guard returns; route now allowed to resolve)
  │
  ▼  [Nuxt swaps page — old unmounts, new mounts]   ← HIDDEN behind the cover
  │
  ▼  nuxtApp.hook('page:finish')             ← new component IS in DOM (Suspense onResolve + nextTick)
  │     • scroll-to-top happens here, under cover (see §6.3 — router.options.ts scrollBehavior)
  │     • await nextTick()
  │     • await ready-barrier:  waitForReady(timeoutMs)   ← see §4
  │     • double requestAnimationFrame  (paint guarantee)
  │     • ScrollTrigger.refresh(true)  (if GSAP ScrollTrigger present)
  │     • status: FETCHING → ENTERING
  │     • await enter(ctx)  ← REVEAL animation
  │     • status: ENTERING → IDLE; resume Lenis
  │
  ▼  PAGE FULLY VISIBLE & INTERACTIVE
```

**Why these hooks (corrects the original draft):**
- **Cover on `router.beforeResolve`**, NOT `beforeEach` — runs last before confirmation, only for navigations that will succeed; awaiting a GSAP timeline here reliably holds the old page on screen (DOM swap is step 11, after step 8).
- **Reveal on `page:finish`**, NOT `router.afterEach` — `afterEach` fires *before* the DOM update (step 10 vs 11), so it's too early. `page:finish` fires from `<Suspense>` `onResolve` after `await nextTick()`, when the new component is genuinely in the DOM.
- Do **not** rely on `page:transition:finish` — it only fires when a native `pageTransition` is configured (which we disable).

**`sync` mode:** when a resolved transition sets `sync: true`, `leave` and `enter` run concurrently with both `from` and `to` containers exposed in the context. The adapter must keep the old container in the DOM until `enter` resolves (achieved via overlay choreography, since Vue/Suspense briefly mounts new before unmounting old anyway).

---

## 4. Reveal-Timing: the "never pops" guarantee

Two layers, in order:

1. **Mount + paint:** `page:finish` → `await nextTick()` → double `requestAnimationFrame`. (For a stricter post-paint guarantee, `rAF → setTimeout(0)` is available behind a config flag, since double-rAF is a heuristic, not a spec guarantee.)
2. **Animation-ready barrier (optional, opt-in per page):** pages whose entrance animations take time to wire up can call `markTransitionPending()` / `markTransitionReady()` (a counter in state). The adapter does `await waitForReady(timeoutMs)` — the reveal waits *exactly* until every registered page signals ready, capped by `readyTimeout` (default e.g. 400ms) so a forgotten signal can never hang the overlay forever.

This replaces the original draft's hard-coded `250ms` guess with something deterministic, while keeping a safe upper bound.

---

## 5. Public API

### 5.1 Registering transitions — `definePageTransition`
Barba-like "init" feel, called inside a client plugin or `app.vue` setup.

```ts
// plugins/transitions.client.ts (consumer)
export default defineNuxtPlugin(() => {
  // Default (catch-all) transition — the 90% case
  definePageTransition({
    leave: ({ overlay }) => gsap.to(overlay.el, { scaleY: 1, transformOrigin: 'bottom' }),
    enter: ({ overlay }) => gsap.to(overlay.el, { scaleY: 0, transformOrigin: 'top' }),
  })

  // Art-directed, per-route — the Awwwards case
  definePageTransition({
    name: 'project-zoom',
    from: { namespace: 'home' },
    to:   { namespace: 'project' },
    sync: true,
    leave: ({ from }) => gsap.to(from, { scale: 1.2, autoAlpha: 0, duration: 0.8 }),
    enter: ({ to })   => gsap.from(to, { scale: 0.8, autoAlpha: 0, duration: 0.8 }),
  })
})
```

### 5.2 The transition context (`ctx`) passed to every hook
```ts
interface TransitionContext {
  from: HTMLElement | null      // outgoing page root (#main-content of old page; null on first load)
  to:   HTMLElement | null      // incoming page root
  overlay: {                    // the developer's own overlay, exposed as refs
    el: HTMLElement             // the <SeamlessOverlay> root
    refs: Record<string, HTMLElement | HTMLElement[]>  // named refs the dev registered
  }
  route: { from: RouteLocation; to: RouteLocation }
  trigger: HTMLElement | 'router' | 'back' | 'forward'
  done: () => void              // escape hatch for non-promise animation APIs
}
```

### 5.3 Rule resolution (`from` / `to`)
Each accepts `{ namespace?, route?, custom? }`. Namespace comes from `definePageMeta({ seamless: { namespace: 'project' } })` or `route.meta`. Scoring (highest wins): `from+to` > `to` > `from` > no-rule (catch-all); within a keyword `custom` > `route` > `namespace`; ties broken by declaration order. AND semantics within a matched transition. Mirrors Barba exactly.

### 5.4 Global hooks & state — `useSeamlessTransition()`
```ts
const { status, isTransitioning, onBefore, onAfter, markTransitionPending, markTransitionReady } =
  useSeamlessTransition()
```
Global hooks (`onBefore`, `onAfterLeave`, `onBeforeEnter`, `onAfter`, …) fire on every navigation regardless of which transition matched.

### 5.5 The overlay component — `<SeamlessOverlay>`
Developer owns 100% of the markup. The module never renders pixels — only provides positioning scaffolding and a ref/context.

```vue
<!-- layouts/default.vue (consumer) -->
<template>
  <div>
    <main id="main-content"><NuxtPage /></main>

    <SeamlessOverlay v-slot="{ register }">
      <!-- ANY markup: panels, SVG, <canvas>, Three.js mount point -->
      <div v-for="i in 4" :key="i" :ref="el => register('panels', el)" class="panel" />
    </SeamlessOverlay>
  </div>
</template>
```
- Renders client-only (`v-if mounted` internally) → no hydration mismatch; `position: fixed; inset: 0; z-index: high; pointer-events: none` scaffolding only.
- `register(name, el)` collects named refs into `ctx.overlay.refs`.
- Single root element (Nuxt 5 placeholder-node compatibility).

### 5.6 Module config (`nuxt.config.ts`)
```ts
export default defineNuxtConfig({
  modules: ['nuxt-seamless-transition'],
  seamlessTransition: {
    enabled: true,
    readyTimeout: 400,        // ms cap for the ready-barrier
    scrollUnderCover: true,   // override scrollBehavior to jump-to-top while covered
    lenis: true,              // auto pause/resume window.lenis if present
    respectReducedMotion: true,
    paintStrictness: 'double-raf' | 'raf-timeout',
  },
})
```
Typed end-to-end: `meta.configKey: 'seamlessTransition'` augments `nuxt.config`; `addTypeTemplate` augments `PublicRuntimeConfig`.

---

## 6. Robustness (the non-negotiables)

1. **Navigation failures** — on cancelled / aborted / redirected / back-forward nav, `.kill()` the in-flight timeline, reset state to IDLE, force the overlay hidden, resume Lenis. Detected via `afterEach((to, from, failure) => isNavigationFailure(...))` and a module-level timeline ref killed at the top of each guard.
2. **Reduced motion** — hard branch via `gsap.matchMedia()` with a `reduceMotion` condition; **default to the no-motion path on SSR** to avoid hydration mismatch; detect client-side post-hydration. When reduced, transitions become instant (overlay still covers the swap, just without animated motion).
3. **Scroll-under-cover** — ship an `app/router.options.ts` `scrollBehavior` that resolves the jump-to-top *immediately* (while covered) instead of Nuxt's default (which scrolls *after* the transition — wrong order). Gated by `scrollUnderCover` config.
4. **View Transitions off** — module sets `experimental.viewTransition` is left untouched/false guidance documented; never enable it (conflicts with GSAP overlay).
5. **Disable native transitions** — module sets `nuxt.options.app.pageTransition = false` and `layoutTransition = false` in `setup`, guarded by `options.enabled`.
6. **Drive everything through `pageTransition`, not `layoutTransition`** — preserves scroll restoration (layout transitions break it). Documented constraint.
7. **Error recovery** — `leave`/`enter` wrapped in try/catch; any throw forces overlay hidden + state reset so the screen is never left permanently covered.

---

## 7. Packaging (distributable module)

- Scaffold via `@nuxt/module-builder` (`npm create nuxt -- -t module`).
- `package.json`: `"type": "module"`, `main: dist/module.mjs`, `exports` with `types`, `files: ["dist"]`, `prepack: nuxt-module-build build`.
- **Dependencies:** `@nuxt/kit` (build-time).
- **Peer dependencies:** `gsap` only. (Optional peer: `gsap/ScrollTrigger` usage is feature-detected at runtime, not required.)
- **No Pinia dependency.**
- Runtime code never imported into `src/module.ts`; only referenced via `createResolver(import.meta.url)` + `resolve('./runtime/...')`.
- `runtime/app/` layout for Nuxt 4 type-checking parity.

---

## 8. Testing Strategy

- **Core (pure unit, vitest):** resolver specificity scoring, rule matching (namespace/route/custom), state-machine transitions, ready-barrier timeout logic, promise-gated sequencing. No DOM, no Nuxt.
- **Adapter (@nuxt/test-utils):** module sets `pageTransition:false`; plugin registers; `page:finish` reveal fires after mount; nav-failure recovery; reduced-motion branch; scroll-under-cover behavior.
- **Playground (manual + visual):** fade, curtain, slide (sync), SVG/clip-path demos; back/forward; rapid-click cancellation; reduced-motion OS setting.

---

## 9. v1 Scope vs Deferred

**v1 (the full power layer — what makes it worth using):**
- Framework-agnostic core (registry, resolver, scoring, lifecycle, state).
- Nuxt adapter with correct cover/reveal timing + ready-barrier.
- `definePageTransition`, `useSeamlessTransition`, `<SeamlessOverlay>`.
- `from`/`to`/`custom` rules + specificity resolver.
- `sync` mode, global hooks.
- Reduced-motion, scroll-under-cover, Lenis pause, nav-failure recovery.
- Typed config end-to-end. Playground with 3–4 demos.

**Deferred to v2+:**
- "Views" API (per-namespace setup/teardown) — largely redundant with Vue lifecycle.
- SSR-rendered overlay niceties.
- Additional framework adapters (Astro / Vue SPA) — enabled by the agnostic core, not built yet.
- Devtools panel.

---

## 10. Open Questions (resolve during planning)

- Final package name.
- Exact default `readyTimeout` value (start 400ms, tune in playground).
- Whether `<SeamlessOverlay>` should also support a fully headless mode (`useSeamlessOverlay()` composable) for devs who want zero module-rendered wrapper. (Lean: yes, but ship component-first in v1.)
