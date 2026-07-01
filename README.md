# nuxt-seamless-transition

> Barba-style page transition orchestration for Nuxt. **You own the visual; it owns the timing.**

`nuxt-seamless-transition` is a Nuxt 3/4 module that solves the *hard part* of page
transitions — the **orchestration**: cover the screen before the route swaps, reveal it
only after the new page has actually mounted and painted — while leaving **100% of the
visual** to you via Barba-style `leave` / `enter` hooks.

It's the engine Barba.js would be if it were built for Nuxt. Vue Router already owns
navigation, mounting, and prefetching; this module owns only the timing Nuxt makes hard.

- **Framework-agnostic core** — transition registry, `from`/`to` rule resolver with
  specificity scoring, lifecycle state machine, ready-barrier — pure TypeScript, fully
  unit-tested, zero framework imports.
- **Thin Nuxt adapter** — a client plugin, two composables, and an overlay component.
- **GSAP is the only peer dependency**, and only if your transitions use it.
- **No Pinia.** State is a small self-contained reactive store.

---

## Installation

```bash
npm install nuxt-seamless-transition gsap
```

`gsap` is a peer dependency (`^3.12.0`) — install it yourself; the module never bundles it.
Any promise/thenable-returning animation library works, but GSAP is the typical choice.

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['nuxt-seamless-transition'],
})
```

The module automatically disables Nuxt's native `pageTransition` and `layoutTransition`
(it owns transitions itself).

---

## Quick start

Two pieces: **(1)** mount the overlay once at your app root, **(2)** register a transition.

### 1. Mount `<SeamlessOverlay>` at the app root

The overlay must live **outside `<NuxtPage>`** (in `app.vue` or a persistent layout) so it
survives navigation. You own the markup inside it — panels, SVG, `<canvas>`, WebGL, anything.
The wrapper around `<NuxtPage>` must match `contentSelector` (default `#main-content`).

```vue
<!-- app.vue (or layouts/default.vue) -->
<template>
  <div>
    <main id="main-content">
      <NuxtPage />
    </main>

    <SeamlessOverlay v-slot="{ register }">
      <!-- ANY markup — this is 100% yours -->
      <div
        v-for="i in 4"
        :key="i"
        :ref="(el) => register('panels', el)"
        class="panel"
      />
    </SeamlessOverlay>
  </div>
</template>

<style>
.panel {
  position: fixed; top: 0; height: 100%; width: 25%;
  background: #d51e33; transform: translateY(100%);
}
.panel:nth-child(1) { left: 0 }
.panel:nth-child(2) { left: 25% }
.panel:nth-child(3) { left: 50% }
.panel:nth-child(4) { left: 75% }
</style>
```

`register(name, el)` collects named refs into `ctx.overlay.refs` for your hooks. Repeated
names accumulate into an array (e.g. four panels → `refs.panels` is an array of four).

> ⚠️ Two contracts that will silently break the effect if ignored:
> - **`<SeamlessOverlay>` must be mounted once at the app root**, not inside a page/layout
>   that unmounts across navigation.
> - **An element must match `contentSelector`** (default `#main-content`) wrapping
>   `<NuxtPage>`. If nothing matches, `ctx.from`/`ctx.to` are `null` and you'll get a dev-mode
>   console warning.

### 2. Register a transition

Call `definePageTransition` in a client plugin. Return a GSAP timeline (or any promise) from
`leave`/`enter` — the engine awaits it. That's the whole contract.

```ts
// plugins/transitions.client.ts
import gsap from 'gsap'

export default defineNuxtPlugin(() => {
  definePageTransition({
    leave: ({ overlay }) => {
      gsap.set(overlay.refs.panels, { y: '100%' })
      return gsap.to(overlay.refs.panels, { y: '0%', duration: 0.5, stagger: 0.08, ease: 'power2.out' })
    },
    enter: ({ overlay }) =>
      gsap.to(overlay.refs.panels, { y: '-100%', duration: 0.5, stagger: 0.08, ease: 'power2.in' })
        .then(() => gsap.set(overlay.refs.panels, { y: '100%' })),
  })
})
```

That's a complete seamless transition. Everything below is power you opt into.

---

## Per-route art direction — `from` / `to` rules

The Awwwards feature: animate `home → project` differently from `project → project`, with no
`if/else`. Tag transitions with `from`/`to` rules; the most specific match wins.

```ts
definePageTransition({
  name: 'home-to-project',
  from: { namespace: 'home' },
  to:   { namespace: 'project' },
  leave: ({ overlay }) => gsap.to(overlay.refs.panels, { autoAlpha: 1, duration: 0.4 }),
  enter: ({ overlay }) => gsap.to(overlay.refs.panels, { autoAlpha: 0, duration: 0.4 }),
})
```

Namespaces come from route meta:

```ts
// pages/projects/[slug].vue
definePageMeta({ seamless: { namespace: 'project' } })
```

**Rule sides** accept `{ namespace, route, custom }`:

- `namespace` — string or array, matched against `meta.seamless.namespace`.
- `route` — string or array, matched against the Vue Router route `name`.
- `custom(ctx) => boolean` — arbitrary predicate; can read `ctx.trigger`, `ctx.route`, etc.

**Resolution (Barba specificity):** `from + to` beats `to`-only beats `from`-only beats a
no-rule catch-all. Within equal side-shape, `custom` > `route` > `namespace`. Ties break by
declaration order. All conditions in a matched transition must pass (AND).

---

## Transition object reference

| Field | Type | Purpose |
|---|---|---|
| `name` | `string` | Label; also used for `'self'` and named lookups. |
| `from` / `to` | `RuleSide` | Per-route matching (see above). |
| `sync` | `boolean` | Run `leave` and `enter` concurrently (overlay-level; see limitations). |
| `leave(ctx)` | `=> promise` | Cover animation. Return a timeline/promise; the engine awaits it. |
| `enter(ctx)` | `=> promise` | Reveal animation. |
| `once(ctx)` | `=> promise` | Runs only on the first client load (intro). |
| `beforeLeave` / `afterLeave` | `=> promise` | Per-transition wrappers around `leave`. |
| `beforeEnter` / `afterEnter` | `=> promise` | Per-transition wrappers around `enter`. |

**Named `self` transition** — a transition named `'self'` runs when you navigate to the URL
you're already on (e.g. re-clicking the active link):

```ts
definePageTransition({
  name: 'self',
  leave: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '50%', duration: 0.2 }),
  enter: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '100%', duration: 0.2 }),
})
```

### The context (`ctx`)

```ts
interface TransitionContext {
  from: HTMLElement | null      // the content element (contentSelector) — see limitations
  to:   HTMLElement | null
  overlay: {
    el: HTMLElement | null      // the <SeamlessOverlay> root
    refs: Record<string, HTMLElement | HTMLElement[]>  // your registered refs
  }
  route: { from: RouteInfo; to: RouteInfo }            // { namespace, name, path }
  trigger: HTMLElement | 'router' | 'back' | 'forward' // the clicked <a>, or a marker
  reducedMotion: boolean        // honor this to shorten/skip motion (see below)
  done: () => void              // reserved — return a promise instead
}
```

---

## Global hooks & state — `useSeamlessTransition()`

```ts
const {
  status,                  // reactive: 'IDLE' | 'LEAVING' | 'FETCHING' | 'ENTERING'
  isTransitioning,         // reactive boolean
  stage,                   // reactive: 'none' | 'leaving' | 'entering' (friendly projection)
  registerHooks,           // global hooks for every navigation
  registerScroll,          // hand the module your smooth-scroll instance (see below)
  markTransitionPending,   // ready-barrier: "my entrance animation is still wiring up"
  markTransitionReady,     // ready-barrier: "…now it's ready"
  reset,
} = useSeamlessTransition()
```

**Global hooks** fire on every navigation regardless of which transition matched — ideal for
cross-cutting concerns:

```ts
registerHooks({
  before:      (ctx) => { /* analytics, focus mgmt */ },
  afterLeave:  (ctx) => {},
  beforeEnter: (ctx) => {},
  after:       (ctx) => {},
})
```

**`stage`** is a friendly projection of the internal state machine for driving in-page UI
(e.g. fade your navbar while leaving) without learning the four internal states:

```vue
<template>
  <nav :class="{ dimmed: stage !== 'none' }">…</nav>
</template>
<script setup>
const { stage } = useSeamlessTransition()
</script>
```

---

## Smooth scroll (Lenis) integration

Register your Lenis (or any `{ stop, start }`-shaped) instance and the module pauses/resumes
it around every transition:

```ts
import Lenis from 'lenis'

const lenis = new Lenis()
const { registerScroll } = useSeamlessTransition()
registerScroll(lenis)
```

If you don't register one, the module falls back to `window.lenis` when present. Disable the
whole behavior with `seamlessTransition: { lenis: false }`.

**GSAP ScrollTrigger** is refreshed automatically after each swap when
`window.ScrollTrigger` is present — no wiring needed.

---

## Reduced motion

The module **always covers the swap** — even under `prefers-reduced-motion` — so the raw
page flip is never visible. What it *doesn't* do is decide how much your animation moves:
that's yours to honor via `ctx.reducedMotion`.

```ts
definePageTransition({
  leave: ({ overlay, reducedMotion }) =>
    gsap.to(overlay.refs.panels, {
      y: '0%',
      duration: reducedMotion ? 0 : 0.5,   // instant, but still covers
      stagger: reducedMotion ? 0 : 0.08,
    }),
})
```

Disable the behavior with `seamlessTransition: { respectReducedMotion: false }` (then
`ctx.reducedMotion` is always `false`).

---

## Opting out per route

Skip the transition entirely for specific routes (tab-like sub-nav, filter changes) — the
page swaps with no cover:

```ts
definePageMeta({ seamless: false })
```

---

## Ready-barrier — never reveal too early

For pages whose entrance animations take a beat to wire up, tell the reveal to wait *exactly*
long enough (capped by `readyTimeout`, so a forgotten signal can never freeze the overlay):

```ts
const { markTransitionPending, markTransitionReady } = useSeamlessTransition()

onMounted(() => {
  markTransitionPending()
  await setupHeavyScrollTriggerScene()
  markTransitionReady()   // reveal proceeds now (or at readyTimeout, whichever first)
})
```

---

## Configuration

```ts
export default defineNuxtConfig({
  modules: ['nuxt-seamless-transition'],
  seamlessTransition: {
    enabled: true,                 // master switch
    readyTimeout: 400,             // ms cap for the ready-barrier
    scrollUnderCover: true,        // jump to top while covered (not after)
    lenis: true,                   // auto pause/resume the registered/window Lenis
    respectReducedMotion: true,    // expose ctx.reducedMotion; SSR-safe
    paintStrictness: 'double-raf', // 'double-raf' | 'raf-timeout' reveal timing
    contentSelector: '#main-content', // element wrapping <NuxtPage>
  },
})
```

| Option | Default | Description |
|---|---|---|
| `enabled` | `true` | Turn the whole module off (restores native transitions). |
| `readyTimeout` | `400` | Max ms the reveal waits for `markTransitionReady`. |
| `scrollUnderCover` | `true` | Scroll to top while the overlay covers, via a `scrollBehavior` override. |
| `lenis` | `true` | Pause/resume the registered smooth-scroll instance during transitions. |
| `respectReducedMotion` | `true` | Populate `ctx.reducedMotion` from the OS setting (client-side, SSR-safe). |
| `paintStrictness` | `'double-raf'` | `'double-raf'` (fast) or `'raf-timeout'` (stricter post-paint). |
| `contentSelector` | `'#main-content'` | CSS selector for the `<NuxtPage>` wrapper → `ctx.from`/`ctx.to`. |

---

## How it works

```
USER CLICKS <NuxtLink>
  │
  ▼  router.beforeResolve   → COVER: await your leave() timeline (holds the swap)
  │
  ▼  [Nuxt swaps the page — old unmounts, new mounts]   ← hidden behind the cover
  │
  ▼  page:finish            → new component is in the DOM
  │     • scroll to top (under cover) · nextTick · ready-barrier · double-rAF
  │     • ScrollTrigger.refresh() if present
  │     • REVEAL: await your enter() timeline
  │
  ▼  PAGE FULLY VISIBLE & INTERACTIVE
```

Covering happens on `beforeResolve` (which reliably blocks the DOM swap). Revealing happens
on Nuxt's `page:finish` (the earliest point the new component is genuinely mounted) — **not**
`router.afterEach`, which fires before the DOM updates. Each navigation carries a token so a
cover is only ever revealed by its own reveal, even under rapid clicks.

**Robustness built in:** rapid-navigation safety (per-nav token), error/watchdog recovery
(`router.onError`, `app:error`, and a timeout so a thrown page can't freeze the site under the
overlay), navigation-failure recovery, a locked `once` phase, and snapshotted overlay refs so
a mid-transition unmount can't break the reveal.

---

## Limitations & contracts

- **Single content container.** `ctx.from` and `ctx.to` are the *same* live element (the swap
  happens in place inside `contentSelector`). Classic Barba dual-container crossfades
  (old + new node visible at once) are not supported — the overlay-cover model is the
  intended approach. `sync` mode animates the overlay + revealed page concurrently, not a true
  old↔new crossfade.
- **Overlay root-mount required.** Mount `<SeamlessOverlay>` once at the app root; if it lives
  in a layout/page that unmounts across navigation, the reveal can't target it.
- **`contentSelector` must match** an element wrapping `<NuxtPage>`, or `ctx.from`/`ctx.to` are
  `null` (with a dev-mode warning).
- Drive transitions through `pageTransition`, not `layoutTransition` (the module already does).
  Keep `experimental.viewTransition` off (it conflicts with the GSAP overlay).

---

## Development

```bash
npm run dev            # run the playground (multiple demo transitions)
npm run test           # unit + e2e (61 tests)
npm run test:browser   # Playwright regression test (needs a browser)
npm run test:types     # vue-tsc
npm run prepack        # build dist/
```

The `playground/` app demos: staggered panels, an SVG clip-path iris (`/gallery`, proving the
any-visual claim), the `once` intro, the `self` transition, the `seamless: false` opt-out
(`/instant`), and the live `stage` indicator.

---

## License

MIT © Murilo Scigliano
