# nuxt-seamless-transition

> Barba-style page transition orchestration for Nuxt. **You own the visual; it owns the timing.**

`nuxt-seamless-transition` is a Nuxt 3/4 module that handles the hard part of page
transitions — the *orchestration* (cover before the route swaps, reveal after the new
page has painted) — while leaving 100% of the visual design to you via Barba-style
`leave` / `enter` hooks.

The module ships a framework-agnostic, fully unit-tested **core** (transition registry,
`from`/`to` rule resolver with specificity scoring, lifecycle state machine, ready-barrier)
and a thin **Nuxt adapter** (a client plugin, two composables, and an overlay component).

**GSAP is the only peer dependency** — and you only need it if your transitions use it.
There is no Pinia dependency; state is a small self-contained reactive store.

---

## Installation

```bash
npm install nuxt-seamless-transition gsap
```

`gsap` is a **peer dependency** (`^3.12.0`). Install it yourself — the module never bundles
it. You only need GSAP if your transition hooks call GSAP (the typical case); any
promise- or thenable-returning animation library works.

Add the module to your Nuxt config:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['nuxt-seamless-transition'],
})
```

The module automatically disables Nuxt's native `pageTransition` and `layoutTransition` —
it owns transitions now.

---

## Quick start

### 1. Render the overlay

The overlay is the surface your transitions animate. **You own all of its markup.** Drop a
`<SeamlessOverlay>` into your layout and register the elements you want to animate with the
slot-provided `register(name, el)` function. Repeated names accumulate into an array
(e.g. four panels under `'panels'`).

```vue
<!-- layouts/default.vue -->
<template>
  <div>
    <nav>
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/projects/alpha">Alpha</NuxtLink>
    </nav>

    <!-- Your page mounts here. The id is required. -->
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
```

`<SeamlessOverlay>` is client-only (no hydration mismatch) and renders a fixed,
full-viewport, `pointer-events: none` scaffold around your slot content. It also reports its
named refs to the engine so your hooks can reach them via `ctx.overlay.refs`.

> **Note:** Your page content must live inside an element with `id="main-content"`. The
> adapter uses it as the `from`/`to` element in the transition context.

### 2. Tag your pages with a namespace (optional)

Namespaces let the resolver art-direct specific routes. Set them via `definePageMeta`:

```vue
<!-- pages/index.vue -->
<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'home' } })
</script>
```

```vue
<!-- pages/projects/[slug].vue -->
<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'project' } })
</script>
```

### 3. Register your transitions

Call `definePageTransition` inside a **client plugin**. Each hook receives a
`TransitionContext` and may return a promise or a thenable (a GSAP timeline counts) — the
engine awaits it before continuing.

```ts
// plugins/transitions.client.ts
import gsap from 'gsap'

export default defineNuxtPlugin(() => {
  // Default: panels slide up to cover, then up-and-away to reveal.
  definePageTransition({
    leave: ({ overlay }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '100%' })
      return gsap.to(panels, { y: '0%', duration: 0.5, stagger: 0.08, ease: 'power2.out' })
    },
    enter: ({ overlay }) => {
      const panels = overlay.refs.panels
      return gsap.to(panels, { y: '-100%', duration: 0.5, stagger: 0.08, ease: 'power2.in' })
        .then(() => { gsap.set(panels, { y: '100%' }) })
    },
  })
})
```

That's it. Navigating between any two routes now covers the screen with your panels, swaps
the page behind them, and reveals.

---

## Art direction with `from` / `to`

`definePageTransition` is Barba-style: you can register many transitions and the engine
picks the most specific match for each navigation. Each transition may declare a `from`
and/or `to` rule. Within a rule you can match by `namespace`, `route` (Vue Router route
name), or a `custom(ctx) => boolean` matcher.

```ts
// Art-directed: home -> project fades instead of sliding.
definePageTransition({
  name: 'home-to-project',
  from: { namespace: 'home' },
  to: { namespace: 'project' },
  leave: ({ overlay }) => {
    const panels = overlay.refs.panels
    gsap.set(panels, { y: '0%', autoAlpha: 0 })
    return gsap.to(panels, { autoAlpha: 1, duration: 0.4 })
  },
  enter: ({ overlay }) => {
    const panels = overlay.refs.panels
    return gsap.to(panels, { autoAlpha: 0, duration: 0.4 })
      .then(() => { gsap.set(panels, { y: '100%' }) })
  },
})
```

With both transitions registered, `home → project` uses the fade and every other
navigation falls back to the default slide.

### Specificity rules

The resolver scores each candidate and picks the highest (ties broken by declaration
order — register more general transitions first):

1. A transition with **both** `from` and `to` beats `to`-only beats `from`-only beats a
   no-rule default.
2. Within a side, `custom` > `route` > `namespace`.
3. **All** declared conditions on a matched transition must pass (AND semantics).
4. `namespace` and `route` accept an array (e.g. `namespace: ['project', 'about']`).

### Transition object reference

| Field    | Type                                  | Description                                                  |
| -------- | ------------------------------------- | ----------------------------------------------------------- |
| `name`        | `string`                         | Optional label. Also **addressable** — e.g. `name: 'self'` (see below). |
| `from`        | `RuleSide`                       | Match the page you're leaving.                              |
| `to`          | `RuleSide`                       | Match the page you're entering.                             |
| `sync`        | `boolean`                        | Run `leave` and `enter` concurrently (see below).           |
| `leave`       | `(ctx) => HookResult`            | Animate the cover. Awaited before the route swaps.          |
| `enter`       | `(ctx) => HookResult`            | Animate the reveal. Runs after the new page paints.         |
| `once`        | `(ctx) => HookResult`            | Runs only on the very first client load (no `leave`).       |
| `beforeLeave` | `(ctx) => HookResult`            | Per-transition wrapper, awaited just before `leave`.        |
| `afterLeave`  | `(ctx) => HookResult`            | Per-transition wrapper, awaited just after `leave`.         |
| `beforeEnter` | `(ctx) => HookResult`            | Per-transition wrapper, awaited just before `enter`.        |
| `afterEnter`  | `(ctx) => HookResult`            | Per-transition wrapper, awaited just after `enter`.         |

`RuleSide` = `{ namespace?: string | string[]; route?: string | string[]; custom?: (ctx) => boolean }`.

A `HookResult` is `void`, a `Promise`, or any thenable (so a GSAP timeline works directly).

### `sync` mode

By default, `leave` finishes (the cover is fully down) **before** the route swaps and
`enter` runs. Set `sync: true` to run `leave` and `enter` concurrently at reveal time —
useful for crossfade-style transitions where both halves overlap.

> **v1 limitation (intentional):** `ctx.from` and `ctx.to` reference the same
> `#main-content` element because, by the time the reveal fires, the old page has already
> unmounted. True dual-container `sync` (old and new page coexisting as separate DOM nodes)
> is not supported in v1 — `sync` transitions animate the **overlay** in a concurrent
> leave+enter while the page swaps behind it. The `ctx.from`/`ctx.to` fields are kept now so
> the API is forward-compatible.

---

## Barba-parity features

The engine matches Barba.js's ergonomics for the lifecycle features developers reach for
most. All of the following are optional and additive.

### First-load intro: `once`

`once` runs a single time, on the very first client load — there is no page to leave, so
only the reveal side plays. Add it to any transition object; the resolver treats a `once`
on the no-rule default as the catch-all first-load animation.

```ts
definePageTransition({
  once: ({ overlay }) => {
    gsap.set(overlay.refs.panels, { y: '0%' })
    return gsap.to(overlay.refs.panels, { y: '-100%', duration: 0.6, stagger: 0.06, ease: 'power2.inOut' })
      .then(() => { gsap.set(overlay.refs.panels, { y: '100%' }) })
  },
  leave: (/* ... */) => { /* default cover */ },
  enter: (/* ... */) => { /* default reveal */ },
})
```

### Same-URL navigation: `name: 'self'`

Barba's `self` transition. When a navigation lands on the **same URL** it started from
(e.g. re-clicking the active nav link), the engine picks the transition named `self` if one
is registered — instead of the usual no-transition guard. Register it separately from your
default:

```ts
definePageTransition({
  name: 'self',
  leave: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '50%', duration: 0.2 }),
  enter: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '100%', duration: 0.2 }),
})
```

The `self` transition is **only** used for same-URL navigations — it is never picked by the
normal specificity scoring for ordinary route changes.

### Per-transition wrapper hooks

Alongside the global hooks (which fire on every navigation), each transition object can
declare its **own** `beforeLeave` / `afterLeave` / `beforeEnter` / `afterEnter` wrappers.
They run inside that transition only, nested within the global hooks:

```
global before → beforeLeave → leave → afterLeave → global afterLeave
global beforeEnter → beforeEnter → enter → afterEnter → global after
```

```ts
definePageTransition({
  beforeLeave: (ctx) => { /* prep just for this transition */ },
  leave:       (ctx) => { /* animate cover */ },
  afterLeave:  (ctx) => { /* cover is down */ },
  beforeEnter: (ctx) => { /* new page painted */ },
  enter:       (ctx) => { /* animate reveal */ },
  afterEnter:  (ctx) => { /* reveal finished */ },
})
```

Each wrapper is awaited (return a promise or thenable to hold the sequence).

### Addressable named transitions

Give a transition a `name` and it becomes addressable — `name: 'self'` is the built-in
special case, but any name works for organizing and looking up reusable transitions.

```ts
definePageTransition({ name: 'crossfade', sync: true, leave: /* ... */, enter: /* ... */ })
```

### Accurate click `trigger`

`ctx.trigger` reports **what** initiated the navigation. On a link click it is the clicked
`<a>` element itself (so you can art-direct based on `data-*` attributes or the target);
otherwise it is `'router'` for programmatic navigation or `'back'` for browser
back/forward:

```ts
definePageTransition({
  leave: ({ trigger }) => {
    if (trigger instanceof HTMLElement && trigger.dataset.fast) {
      // faster cover for links tagged data-fast
    }
    // trigger === 'back' | 'router' | HTMLAnchorElement
  },
})
```

### Opt out per route: `seamless: false`

Any page can opt out of transitions entirely — the route swaps instantly with no cover:

```vue
<!-- pages/instant.vue -->
<script setup lang="ts">
definePageMeta({ seamless: false })
</script>
```

Navigations **into** a `seamless: false` route skip the transition; everything else keeps
working normally.

---

## `useSeamlessTransition` composable

Use it anywhere (plugin, component setup) to read transition state, register global hooks,
and drive the ready-barrier.

```ts
const {
  status,                  // ComputedRef<'IDLE' | 'LEAVING' | 'FETCHING' | 'ENTERING'>
  stage,                   // ComputedRef<'none' | 'leaving' | 'entering'>
  isTransitioning,         // ComputedRef<boolean>
  registerHooks,           // (hooks: GlobalHooks) => void
  markTransitionPending,   // () => void
  markTransitionReady,     // () => void
  reset,                   // () => void  (imperative escape hatch)
} = useSeamlessTransition()
```

### `stage` — friendly in-page UI state

`stage` is a coarse projection of the 4-state `status` machine, handy for driving in-page UI
(class bindings, indicators) without matching every internal state. It maps `IDLE → 'none'`,
`LEAVING`/`FETCHING → 'leaving'`, and `ENTERING → 'entering'`:

```vue
<script setup lang="ts">
const { stage } = useSeamlessTransition()
</script>

<template>
  <p>transition stage: {{ stage }}</p>
</template>
```

### Global hooks

Global hooks fire on **every** navigation, around the matched transition — ideal for scroll
resets, analytics, or pausing media:

```ts
const { registerHooks } = useSeamlessTransition()

registerHooks({
  before:      (ctx) => { /* before leave */ },
  afterLeave:  (ctx) => { /* cover is down */ },
  beforeEnter: (ctx) => { /* new page painted, reveal about to start */ },
  after:       (ctx) => { /* reveal finished */ },
})
```

### The ready-barrier: `markTransitionReady`

A page with slow or async entrance animations can tell the engine to hold the reveal until
it's wired up — so the cover lifts at exactly the right moment, never too early. Call
`markTransitionPending()` when the page begins setting up, and `markTransitionReady()` when
it's done:

```vue
<script setup lang="ts">
const { markTransitionPending, markTransitionReady } = useSeamlessTransition()

markTransitionPending()
onMounted(async () => {
  await setupHeavyEntranceAnimations()
  markTransitionReady()
})
</script>
```

The barrier is **safety-capped by `readyTimeout`**: if you ever forget to call
`markTransitionReady`, the reveal proceeds anyway once the timeout elapses, so a missed
signal can never hang the overlay.

---

## Configuration

Configure under the `seamlessTransition` key in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  modules: ['nuxt-seamless-transition'],
  seamlessTransition: {
    enabled: true,
    readyTimeout: 400,
    scrollUnderCover: true,
    lenis: false,
    respectReducedMotion: true,
    paintStrictness: 'double-raf',
  },
})
```

| Option                 | Type                              | Default        | Description                                                                                                                         |
| ---------------------- | --------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`              | `boolean`                         | `true`         | Master switch. When `false`, the module installs nothing.                                                                          |
| `readyTimeout`         | `number`                          | `400`          | Max ms the reveal waits on the ready-barrier before proceeding regardless. Caps any forgotten `markTransitionReady`.               |
| `scrollUnderCover`     | `boolean`                         | `true`         | Scroll to top *while the cover is down* (and register a `scrollBehavior` so the jump never happens after the transition).          |
| `lenis`                | `boolean`                         | `true`         | If you use [Lenis](https://github.com/darkroomengineering/lenis), the engine calls `window.lenis.stop()`/`.start()` around swaps.  |
| `respectReducedMotion` | `boolean`                         | `true`         | When the OS requests reduced motion, skip the animations but still cover/swap/reveal cleanly.                                       |
| `paintStrictness`      | `'double-raf' \| 'raf-timeout'`   | `'double-raf'` | How aggressively to wait for the new page to paint before revealing. `'double-raf'` is the safe default; `'raf-timeout'` adds a `setTimeout(0)`. |

The resolved public config is type-augmented onto `useRuntimeConfig().public.seamlessTransition`.

---

## How it works

1. **Cover** — on `router.beforeResolve`, the engine runs the matched transition's `leave`
   hook and holds the route swap until the cover is down.
2. **Swap** — Nuxt swaps the page behind the cover; scroll resets under the cover.
3. **Reveal** — on `page:finish`, the engine waits for paint and the ready-barrier, then
   runs `enter`.

Navigation failures and same-path navigations are guarded and reset cleanly.

---

## License

MIT © Murilo Scigliano
