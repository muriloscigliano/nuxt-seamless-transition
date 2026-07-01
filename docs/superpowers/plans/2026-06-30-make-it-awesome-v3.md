# Make It Awesome v3 — Implementation Plan

> Implement task-by-task, TDD, one commit per task. Additive; never regress the 45-test baseline.

**Goal:** Push `nuxt-seamless-transition` beyond Barba parity into a genuinely publishable, Awwwards-grade tool: real (not just feature-detected) smooth-scroll + ScrollTrigger integration via an explicit API, a second visually-distinct demo proving the "any visual" claim, and full npm publish readiness.

**Ground truth:**
- Adapter `lenis(action)` currently reads `(window as any).lenis` — fragile; requires a global. We'll add an explicit `registerScroll()` API while keeping the `window.lenis` fallback.
- ScrollTrigger is feature-detected via `(window as any).ScrollTrigger` in the reveal — works but untested and implicit.
- Config: `{ enabled, readyTimeout, scrollUnderCover, lenis, respectReducedMotion, paintStrictness }`.
- Types are augmented via `addTypeTemplate` in `src/module.ts`.

---

## Task A1: Explicit scroll-integration API (`registerScroll`)

Replace reliance on `window.lenis` with a first-class registration API, keeping backward-compat fallback. Pure logic is unit-tested.

**Files:**
- Create: `src/core/scroll.ts` (pure integration-controller logic)
- Create: `test/core/scroll.test.ts`
- Modify: `src/runtime/state.client.ts` (hold the registered scroll instance)
- Modify: `src/runtime/composables/useSeamlessTransition.ts` (expose `registerScroll`)
- Modify: `src/runtime/plugin.client.ts` (use registered instance, fallback to window.lenis)

- [ ] **Step 1: Failing test — pure scroll controller**

Create `test/core/scroll.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { createScrollController } from '../../src/core/scroll'

describe('scroll controller', () => {
  it('does nothing when no instance registered and no fallback', () => {
    const sc = createScrollController(() => null)
    expect(() => sc.pause()).not.toThrow()
    expect(() => sc.resume()).not.toThrow()
  })

  it('calls stop/start on a registered lenis-like instance', () => {
    const inst = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => null)
    sc.register(inst)
    sc.pause(); sc.resume()
    expect(inst.stop).toHaveBeenCalledOnce()
    expect(inst.start).toHaveBeenCalledOnce()
  })

  it('prefers a registered instance over the fallback', () => {
    const registered = { stop: vi.fn(), start: vi.fn() }
    const fallback = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => fallback)
    sc.register(registered)
    sc.pause()
    expect(registered.stop).toHaveBeenCalledOnce()
    expect(fallback.stop).not.toHaveBeenCalled()
  })

  it('uses the fallback when nothing registered', () => {
    const fallback = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => fallback)
    sc.pause()
    expect(fallback.stop).toHaveBeenCalledOnce()
  })

  it('tolerates an instance missing stop/start', () => {
    const sc = createScrollController(() => ({} as any))
    expect(() => { sc.pause(); sc.resume() }).not.toThrow()
  })
})
```

- [ ] **Step 2: Run — FAIL** (`npm run test -- scroll`)

- [ ] **Step 3: Implement pure controller**

Create `src/core/scroll.ts`:

```ts
/** A smooth-scroll instance we can pause/resume (Lenis-shaped). */
export interface ScrollInstance {
  stop?: () => void
  start?: () => void
}

export interface ScrollController {
  register: (instance: ScrollInstance | null) => void
  pause: () => void
  resume: () => void
}

/**
 * Controls a smooth-scroll instance during transitions.
 * `getFallback` supplies a legacy instance (e.g. window.lenis) when none registered.
 */
export function createScrollController(getFallback: () => ScrollInstance | null): ScrollController {
  let registered: ScrollInstance | null = null
  const active = () => registered ?? getFallback()
  return {
    register(instance) { registered = instance },
    pause() { const i = active(); if (i && typeof i.stop === 'function') i.stop() },
    resume() { const i = active(); if (i && typeof i.start === 'function') i.start() },
  }
}
```

- [ ] **Step 4: Run — PASS** (5 tests)

- [ ] **Step 5: Hold the controller in the singleton**

In `src/runtime/state.client.ts`, add after the `lifecycle` line:

```ts
import { createScrollController } from '../core/scroll'
```

Add near the other singletons:

```ts
const scroll = createScrollController(() =>
  (typeof window !== 'undefined' ? (window as any).lenis : null) ?? null,
)
```

And add `scroll` to the returned object of `useSeamlessSingleton`.

- [ ] **Step 6: Expose `registerScroll` from the composable**

In `src/runtime/composables/useSeamlessTransition.ts`, destructure `scroll` from the singleton and add to the returned object:

```ts
    /** Register your smooth-scroll instance (e.g. Lenis) so transitions pause/resume it. */
    registerScroll(instance: { stop?: () => void, start?: () => void } | null) { scroll.register(instance) },
```

- [ ] **Step 7: Use the controller in the adapter**

In `src/runtime/plugin.client.ts`, destructure `scroll` from the singleton, and replace the `lenis()` function body so it delegates (keep the `cfg.lenis` gate):

```ts
  function lenis(action: 'stop' | 'start') {
    if (!cfg.lenis) return
    if (action === 'stop') scroll.pause()
    else scroll.resume()
  }
```

- [ ] **Step 8: Verify + commit**

Run: `npm run dev:prepare && npm run test && npm run test:types`

```bash
git add src/core/scroll.ts test/core/scroll.test.ts src/runtime/state.client.ts src/runtime/composables/useSeamlessTransition.ts src/runtime/plugin.client.ts
git commit -m "feat: explicit registerScroll API for Lenis/smooth-scroll (window.lenis fallback kept)"
```

---

## Task A2: ScrollTrigger refresh — explicit + tested

Make the ScrollTrigger refresh explicit and unit-test the decision.

**Files:**
- Create: `src/core/scrolltrigger.ts` (pure: decide + invoke refresh on a provided ST-like object)
- Create: `test/core/scrolltrigger.test.ts`
- Modify: `src/runtime/plugin.client.ts` (use the helper)

- [ ] **Step 1: Failing test**

Create `test/core/scrolltrigger.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { refreshScrollTrigger } from '../../src/core/scrolltrigger'

describe('refreshScrollTrigger', () => {
  it('no-ops when ST is null/undefined', () => {
    expect(() => refreshScrollTrigger(null)).not.toThrow()
    expect(() => refreshScrollTrigger(undefined)).not.toThrow()
  })
  it('calls refresh(true) when ST has refresh', () => {
    const ST = { refresh: vi.fn() }
    refreshScrollTrigger(ST)
    expect(ST.refresh).toHaveBeenCalledWith(true)
  })
  it('no-ops when refresh is not a function', () => {
    expect(() => refreshScrollTrigger({ refresh: 123 } as any)).not.toThrow()
  })
})
```

- [ ] **Step 2: Run — FAIL** (`npm run test -- scrolltrigger`)

- [ ] **Step 3: Implement**

Create `src/core/scrolltrigger.ts`:

```ts
/** Minimal shape of GSAP ScrollTrigger we depend on. */
export interface ScrollTriggerLike { refresh?: (safe?: boolean) => void }

/** Refresh ScrollTrigger after a page swap, if present. Safe with null/partial objects. */
export function refreshScrollTrigger(ST: ScrollTriggerLike | null | undefined): void {
  if (ST && typeof ST.refresh === 'function') ST.refresh(true)
}
```

- [ ] **Step 4: Run — PASS** (3 tests)

- [ ] **Step 5: Use it in the adapter**

In `src/runtime/plugin.client.ts`, add the import:

```ts
import { refreshScrollTrigger } from '../core/scrolltrigger'
```

Replace the inline block in the reveal:

```ts
      // Refresh ScrollTrigger if present (feature-detected, GSAP optional).
      const ST = (window as any).ScrollTrigger
      if (ST && typeof ST.refresh === 'function') ST.refresh(true)
```

with:

```ts
      refreshScrollTrigger(typeof window !== 'undefined' ? (window as any).ScrollTrigger : null)
```

- [ ] **Step 6: Verify + commit**

Run: `npm run dev:prepare && npm run test && npm run test:types`

```bash
git add src/core/scrolltrigger.ts test/core/scrolltrigger.test.ts src/runtime/plugin.client.ts
git commit -m "feat(core): extract + test ScrollTrigger refresh helper"
```

---

## Task A3: Second visual demo — SVG clip-path curtain

Prove the "any visual, we own only timing" claim with a demo that is NOT panels: an SVG/clip-path shape reveal on its own route, using a distinct overlay via a second layout OR a per-page override. Simplest: a second layout that renders a different overlay shape and its own transition registration.

**Files:**
- Create: `playground/layouts/shape.vue` (overlay = one full-screen div animated via clip-path)
- Create: `playground/pages/gallery.vue` (uses `layout: 'shape'`, namespace 'gallery')
- Modify: `playground/plugins/transitions.client.ts` (add a `to: { namespace: 'gallery' }` clip-path transition)
- Modify: `playground/layouts/default.vue` (nav link to /gallery)

- [ ] **Step 1: Add the shape layout**

Create `playground/layouts/shape.vue`:

```vue
<template>
  <div>
    <nav style="position:fixed;top:0;z-index:10;display:flex;gap:1rem;padding:1rem">
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/gallery">Gallery</NuxtLink>
    </nav>
    <main id="main-content"><slot /></main>

    <SeamlessOverlay v-slot="{ register }">
      <div :ref="(el) => register('shape', el)" class="shape-cover" />
    </SeamlessOverlay>
  </div>
</template>

<style>
.shape-cover {
  position: fixed;
  inset: 0;
  background: #111;
  /* start fully revealed (hidden): a circle of radius 0 */
  clip-path: circle(0% at 50% 50%);
}
</style>
```

- [ ] **Step 2: Add the gallery page**

Create `playground/pages/gallery.vue`:

```vue
<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Gallery</h1>
    <p>Iris/clip-path reveal — a completely different visual, same engine.</p>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'shape', seamless: { namespace: 'gallery' } })
</script>
```

- [ ] **Step 3: Register the clip-path transition**

In `playground/plugins/transitions.client.ts`, add before the closing `})`:

```ts
  // Iris reveal for the gallery (clip-path) — proves the visual is 100% developer-owned.
  definePageTransition({
    name: 'iris',
    to: { namespace: 'gallery' },
    leave: ({ overlay }) => gsap.fromTo(overlay.refs.shape,
      { clipPath: 'circle(0% at 50% 50%)' },
      { clipPath: 'circle(150% at 50% 50%)', duration: 0.6, ease: 'power2.inOut' }),
    enter: ({ overlay }) => gsap.to(overlay.refs.shape,
      { clipPath: 'circle(0% at 50% 50%)', duration: 0.6, ease: 'power2.inOut' }),
  })
```

- [ ] **Step 4: Add nav link**

In `playground/layouts/default.vue`, add inside the `<nav>`:

```vue
      <NuxtLink to="/gallery">Gallery</NuxtLink>
```

- [ ] **Step 5: Verify (prod build too, to catch template issues)**

Run: `npm run dev:prepare && npm run test && npx nuxi build playground`
Expected: all green; gallery route builds.

- [ ] **Step 6: Commit**

```bash
git add playground
git commit -m "docs(playground): add SVG clip-path iris demo proving any-visual claim"
```

---

## Task A4: Publish readiness

**Files:**
- Create: `LICENSE`
- Modify: `package.json` (repository, keywords, author, license, homepage, bugs)
- Modify: `README.md` (badges/install polish)

- [ ] **Step 1: Add MIT LICENSE**

Create `LICENSE` (MIT, author "Murilo Scigliano", year 2026). Use the standard MIT text.

- [ ] **Step 2: Fill package.json metadata**

In `package.json`, ensure these fields exist and are correct (merge, don't remove existing):

```jsonc
{
  "license": "MIT",
  "author": "Murilo Scigliano <dev@murilo.design>",
  "keywords": ["nuxt", "nuxt-module", "page-transition", "gsap", "barba", "animation", "seamless", "router"],
  "repository": { "type": "git", "url": "git+https://github.com/USERNAME/nuxt-seamless-transition.git" },
  "homepage": "https://github.com/USERNAME/nuxt-seamless-transition#readme",
  "bugs": { "url": "https://github.com/USERNAME/nuxt-seamless-transition/issues" }
}
```

> Leave `USERNAME` as a literal placeholder and NOTE it in the report for the human to replace, unless a real repo URL is known.

- [ ] **Step 3: Dry-run the publish**

```bash
npm run prepack
npm publish --dry-run
```

Expected: builds `dist/`, and the dry-run lists the tarball contents = only `dist/` + README + LICENSE + package.json (verify no `src/`, `playground/`, `test/`, `docs/` leak into the package — `files: ["dist"]` should ensure this). Report the tarball file list and total size.

- [ ] **Step 4: Commit**

```bash
git add LICENSE package.json README.md
git commit -m "chore: add LICENSE and publish metadata; verify npm pack contents"
```

---

## Self-Review

- **Lenis** → A1 (explicit `registerScroll` + fallback, pure-tested).
- **ScrollTrigger** → A2 (extracted + tested).
- **Second visual** → A3 (clip-path iris on its own layout/route).
- **Publish** → A4 (LICENSE, metadata, dry-run verifies `files` allowlist).
- **Non-breaking:** all core additions are new files; adapter edits swap inline logic for tested helpers with identical behavior + fallback. Run full `npm run test` after each task; 45 baseline must not drop.
- **Prod-build guard:** A3 runs `nuxi build playground` because it adds templates (the `as`-cast trap). No `as` casts used in the new templates.
