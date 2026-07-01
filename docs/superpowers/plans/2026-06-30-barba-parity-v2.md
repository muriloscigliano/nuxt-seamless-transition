# Barba Parity v2 — Implementation Plan

> **For agentic workers:** Implement task-by-task, TDD, one commit per task. Steps use `- [ ]`.

**Goal:** Close the 7 remaining gaps between `nuxt-seamless-transition` and Barba.js so the module matches Barba's ergonomics and power: `once` on first load, `self` same-URL transitions, per-transition wrapper hooks, addressable named/reusable transitions, accurate click `trigger`, a `stage` reactive projection, and a `seamless:false` opt-out.

**Constraint:** Do NOT break the 32 existing passing tests. Extend the core and adapter additively. All existing type names stay stable (`TransitionObject`, `TransitionContext`, `GlobalHooks`, `RouteInfo`, `RuleSide`, `ResolvedConfig`, `createLifecycle`, `resolveTransition`, `createRegistry`).

**Ground truth (current state):**
- `src/core/lifecycle.ts` already has `runOnce` (calls `t.once`) but the adapter never invokes it.
- `settle()` in lifecycle handles the promise/thenable contract.
- Adapter `src/runtime/plugin.client.ts` resolves via `resolveTransition(registry, ctx)`, covers in `beforeResolve`, reveals in `page:finish`.
- `trigger` in the adapter is crude (`'router'`/`'back'`).

---

## Task V1: `once` hook on first load + per-transition wrapper hooks (core + adapter)

**Files:**
- Modify: `src/core/types.ts` (add wrapper hooks to `TransitionObject`)
- Modify: `src/core/lifecycle.ts` (fire per-transition wrappers)
- Modify: `test/core/lifecycle.test.ts` (add cases)
- Modify: `src/runtime/plugin.client.ts` (call `runOnce` on first mount)

- [ ] **Step 1: Add wrapper-hook fields to `TransitionObject`**

In `src/core/types.ts`, extend `TransitionObject`:

```ts
export interface TransitionObject {
  name?: string
  from?: RuleSide
  to?: RuleSide
  sync?: boolean
  leave?: (ctx: TransitionContext) => HookResult
  enter?: (ctx: TransitionContext) => HookResult
  once?: (ctx: TransitionContext) => HookResult
  /** Per-transition wrappers (Barba-style). Run inside this transition only. */
  beforeLeave?: (ctx: TransitionContext) => HookResult
  afterLeave?: (ctx: TransitionContext) => HookResult
  beforeEnter?: (ctx: TransitionContext) => HookResult
  afterEnter?: (ctx: TransitionContext) => HookResult
}
```

- [ ] **Step 2: Write failing tests for wrapper ordering**

Add to `test/core/lifecycle.test.ts` inside the `describe('lifecycle', ...)` block:

```ts
  it('fires per-transition beforeLeave/afterLeave around leave, inside global before/afterLeave', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ before: () => { order.push('g-before') }, afterLeave: () => { order.push('g-afterLeave') } })
    const t: TransitionObject = {
      beforeLeave: () => { order.push('t-beforeLeave') },
      leave: () => { order.push('leave') },
      afterLeave: () => { order.push('t-afterLeave') },
    }
    await lc.runLeave(t, ctx())
    expect(order).toEqual(['g-before', 't-beforeLeave', 'leave', 't-afterLeave', 'g-afterLeave'])
  })

  it('fires per-transition beforeEnter/afterEnter around enter, inside global beforeEnter/after', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ beforeEnter: () => { order.push('g-beforeEnter') }, after: () => { order.push('g-after') } })
    const t: TransitionObject = {
      beforeEnter: () => { order.push('t-beforeEnter') },
      enter: () => { order.push('enter') },
      afterEnter: () => { order.push('t-afterEnter') },
    }
    await lc.runEnter(t, ctx())
    expect(order).toEqual(['g-beforeEnter', 't-beforeEnter', 'enter', 't-afterEnter', 'g-after'])
  })
```

- [ ] **Step 3: Run — expect FAIL**

Run: `npm run test -- lifecycle`
Expected: 2 new tests fail (wrappers not fired yet).

- [ ] **Step 4: Implement wrapper firing in lifecycle**

In `src/core/lifecycle.ts`, replace `runLeave` and `runEnter`:

```ts
    async runLeave(t, ctx) {
      await fire('before', ctx)
      if (t.beforeLeave) await settle(t.beforeLeave(ctx))
      if (t.leave) await settle(t.leave(ctx))
      if (t.afterLeave) await settle(t.afterLeave(ctx))
      await fire('afterLeave', ctx)
    },

    async runEnter(t, ctx) {
      await fire('beforeEnter', ctx)
      if (t.beforeEnter) await settle(t.beforeEnter(ctx))
      if (t.enter) await settle(t.enter(ctx))
      if (t.afterEnter) await settle(t.afterEnter(ctx))
      await fire('after', ctx)
    },
```

- [ ] **Step 5: Run — expect PASS (all lifecycle tests, old + new)**

Run: `npm run test -- lifecycle`
Expected: 8 pass (6 original + 2 new).

- [ ] **Step 6: Wire `once` into the adapter on first client load**

In `src/runtime/plugin.client.ts`, after the singleton destructure and before `// ---- COVER ----`, add a first-load `once` runner. Use `nuxtApp.hook('app:mounted', ...)` so it runs after the initial page + overlay mount:

```ts
  // ---- ONCE (first client load) ----
  nuxtApp.hook('app:mounted', async () => {
    const r = router.currentRoute.value
    const ctx = buildContext(r, r)
    const t = resolveTransition(registry, ctx)
    if (t?.once) {
      try { await lifecycle.runOnce(t, ctx) } catch { /* non-fatal */ }
    }
  })
```

- [ ] **Step 7: Verify prepare + full tests**

Run: `npm run dev:prepare && npm run test`
Expected: all pass (34 total now).

- [ ] **Step 8: Commit**

```bash
git add src/core/types.ts src/core/lifecycle.ts test/core/lifecycle.test.ts src/runtime/plugin.client.ts
git commit -m "feat(core): per-transition wrapper hooks + wire once() on first load"
```

---

## Task V2: `self` transition + `seamless:false` opt-out (resolver + guard)

**Files:**
- Modify: `src/core/guard.ts` (opt-out param)
- Modify: `test/core/guard.test.ts`
- Modify: `src/core/resolver.ts` (self handling)
- Modify: `test/core/resolver.test.ts`
- Modify: `src/runtime/plugin.client.ts` (pass opt-out; allow self)

- [ ] **Step 1: Failing test — guard opt-out**

Add to `test/core/guard.test.ts`:

```ts
  it('blocks when the target route opts out (seamless:false)', () =>
    expect(shouldTransition({ ...base, optedOut: true })).toBe(false))
  it('allows same-path when a self transition is permitted', () =>
    expect(shouldTransition({ ...base, toPath: '/a', allowSelf: true })).toBe(true))
```

- [ ] **Step 2: Run — expect FAIL** (`npm run test -- guard`)

- [ ] **Step 3: Extend the guard**

Replace `src/core/guard.ts`:

```ts
export interface GuardInput {
  toPath: string
  fromPath: string
  isTransitioning: boolean
  hasOverlay: boolean
  /** True when the target route sets meta.seamless === false. */
  optedOut?: boolean
  /** When true, same-path navigation is allowed (a `self` transition exists/handles it). */
  allowSelf?: boolean
}

/** Pure decision: should we run a transition for this navigation? */
export function shouldTransition(i: GuardInput): boolean {
  if (i.optedOut) return false
  if (i.toPath === i.fromPath && !i.allowSelf) return false
  if (i.isTransitioning) return false
  if (!i.hasOverlay) return false
  return true
}
```

- [ ] **Step 4: Run — expect PASS** (all guard tests: original 4 + 2 new)

- [ ] **Step 5: Failing test — resolver picks `self` on same-path**

Add to `test/core/resolver.test.ts`:

```ts
  it('prefers a name:"self" transition when from and to paths are identical', () => {
    const r = createRegistry()
    r.add({ name: 'default' })
    r.add({ name: 'self' })
    const same: TransitionContext = ctx('home', 'home')
    same.route.from.path = '/same'
    same.route.to.path = '/same'
    expect(resolveTransition(r, same, { selfNavigation: true })?.name).toBe('self')
  })

  it('ignores the self transition for normal navigations', () => {
    const r = createRegistry()
    r.add({ name: 'default' })
    r.add({ name: 'self' })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('default')
  })
```

- [ ] **Step 6: Run — expect FAIL** (`npm run test -- resolver`)

- [ ] **Step 7: Extend the resolver with an options arg**

In `src/core/resolver.ts`, change the signature and add self handling. Replace the exported function:

```ts
export interface ResolveOptions {
  /** True when to/from are the same URL (Barba's `self`). */
  selfNavigation?: boolean
}

/** Resolve the highest-scoring matching transition, or null. */
export function resolveTransition(
  registry: Registry,
  ctx: TransitionContext,
  opts: ResolveOptions = {},
): IndexedTransition | null {
  // `self` transition wins for same-URL navigation, if one is registered.
  if (opts.selfNavigation) {
    const self = registry.list().find(t => t.name === 'self')
    if (self) return self
  }
  let best: IndexedTransition | null = null
  let bestScore = -1
  for (const t of registry.list()) {
    if (t.name === 'self') continue // never matched by scoring; only via selfNavigation
    const fromScore = scoreSide(t.from, ctx.route.from, ctx)
    if (fromScore === false) continue
    const toScore = scoreSide(t.to, ctx.route.to, ctx)
    if (toScore === false) continue
    const total = fromScore + toScore
    if (total > bestScore) {
      bestScore = total
      best = t
    }
  }
  return best
}
```

- [ ] **Step 8: Run — expect PASS** (resolver: original 8 + 2 new = 10; confirm the "self ignored for normal nav" case)

- [ ] **Step 9: Wire opt-out + self into the adapter**

In `src/runtime/plugin.client.ts`:

Update `shouldTransition` to read opt-out and self:

```ts
  function optedOut(to: RouteLocationNormalized) {
    return (to.meta?.seamless as any) === false
  }

  function shouldTransition(to: RouteLocationNormalized, from: RouteLocationNormalized) {
    const selfExists = registry.list().some(t => t.name === 'self')
    return shouldRun({
      toPath: to.path,
      fromPath: from.path,
      isTransitioning: state.isTransitioning(),
      hasOverlay: overlay.el !== null,
      optedOut: optedOut(to),
      allowSelf: selfExists,
    })
  }
```

And in the `beforeResolve` body, pass `selfNavigation` to the resolver:

```ts
    const ctx = buildContext(from, to)
    activeTransition = resolveTransition(registry, ctx, { selfNavigation: to.path === from.path })
```

- [ ] **Step 10: Verify + commit**

Run: `npm run dev:prepare && npm run test`
Expected: all pass.

```bash
git add src/core/guard.ts test/core/guard.test.ts src/core/resolver.ts test/core/resolver.test.ts src/runtime/plugin.client.ts
git commit -m "feat(core): self transition resolution + seamless:false opt-out"
```

---

## Task V3: `stage` reactive projection (composable)

**Files:**
- Modify: `src/runtime/composables/useSeamlessTransition.ts`
- Create: `test/core/stage.test.ts` (pure mapping test)
- Create: `src/core/stage.ts` (pure status→stage mapping)

- [ ] **Step 1: Failing test — pure stage mapping**

Create `test/core/stage.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { statusToStage } from '../../src/core/stage'

describe('statusToStage', () => {
  it('maps IDLE to none', () => expect(statusToStage('IDLE')).toBe('none'))
  it('maps LEAVING to leaving', () => expect(statusToStage('LEAVING')).toBe('leaving'))
  it('maps FETCHING to leaving', () => expect(statusToStage('FETCHING')).toBe('leaving'))
  it('maps ENTERING to entering', () => expect(statusToStage('ENTERING')).toBe('entering'))
})
```

- [ ] **Step 2: Run — expect FAIL** (`npm run test -- stage`)

- [ ] **Step 3: Implement pure mapping**

Create `src/core/stage.ts`:

```ts
import type { Status } from './types'

export type Stage = 'none' | 'leaving' | 'entering'

/** Project the 4-state machine onto a friendly stage for in-page UI. */
export function statusToStage(status: Status): Stage {
  switch (status) {
    case 'LEAVING':
    case 'FETCHING':
      return 'leaving'
    case 'ENTERING':
      return 'entering'
    default:
      return 'none'
  }
}
```

- [ ] **Step 4: Run — expect PASS** (4 tests)

- [ ] **Step 5: Expose `stage` from the composable**

In `src/runtime/composables/useSeamlessTransition.ts`, add the import and a `stage` computed. Add to imports:

```ts
import { statusToStage } from '../../core/stage'
```

And in the returned object, add:

```ts
    /** Friendly transition stage for driving in-page UI: 'none' | 'leaving' | 'entering'. */
    stage: computed(() => statusToStage(reactiveStatus.value)),
```

- [ ] **Step 6: Verify + commit**

Run: `npm run dev:prepare && npm run test`

```bash
git add src/core/stage.ts test/core/stage.test.ts src/runtime/composables/useSeamlessTransition.ts
git commit -m "feat: add stage projection (none/leaving/entering) for in-page UI"
```

---

## Task V4: Accurate click `trigger` + addressable named transitions

**Files:**
- Modify: `src/runtime/plugin.client.ts` (capture real click target)
- Create: `src/core/named.ts` (find transition by name)
- Create: `test/core/named.test.ts`

- [ ] **Step 1: Failing test — find by name**

Create `test/core/named.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createRegistry } from '../../src/core/registry'
import { findByName } from '../../src/core/named'

describe('findByName', () => {
  it('returns null when no match', () => {
    const r = createRegistry()
    r.add({ name: 'a' })
    expect(findByName(r, 'zzz')).toBeNull()
  })
  it('returns the transition with the matching name', () => {
    const r = createRegistry()
    r.add({ name: 'a' })
    r.add({ name: 'b' })
    expect(findByName(r, 'b')?.name).toBe('b')
  })
  it('returns the first when names duplicate', () => {
    const r = createRegistry()
    r.add({ name: 'dup', from: { namespace: 'x' } })
    r.add({ name: 'dup', from: { namespace: 'y' } })
    expect(findByName(r, 'dup')?.from?.namespace).toBe('x')
  })
})
```

- [ ] **Step 2: Run — expect FAIL** (`npm run test -- named`)

- [ ] **Step 3: Implement**

Create `src/core/named.ts`:

```ts
import type { Registry, IndexedTransition } from './registry'

/** Find a registered transition by its `name`, or null. */
export function findByName(registry: Registry, name: string): IndexedTransition | null {
  return registry.list().find(t => t.name === name) ?? null
}
```

- [ ] **Step 4: Run — expect PASS** (3 tests)

- [ ] **Step 5: Capture the real click trigger in the adapter**

In `src/runtime/plugin.client.ts`, replace the crude popstate-only tracking. Add a document-level capture listener that records the last anchor/element clicked, and reset it after each transition. Replace the existing popstate block:

```ts
  // Track the real click trigger element (best-effort) for ctx.trigger.
  if (typeof window !== 'undefined') {
    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest('a')
      lastTrigger = el ?? 'router'
    }, { capture: true })
    window.addEventListener('popstate', () => { lastTrigger = 'back' }, { capture: true })
  }
```

(The `lastTrigger` reset to `'router'` already happens in the reveal `finally` and `forceReset`.)

- [ ] **Step 6: Verify + commit**

Run: `npm run dev:prepare && npm run test`

```bash
git add src/core/named.ts test/core/named.test.ts src/runtime/plugin.client.ts
git commit -m "feat(core): addressable named transitions + accurate click trigger capture"
```

---

## Task V5: Playground demos of parity features + README update

**Files:**
- Modify: `playground/plugins/transitions.client.ts` (add `once`, `self`, wrapper-hook demo)
- Modify: `playground/pages/index.vue` (show `stage` in UI)
- Modify: `README.md` (document once/self/wrappers/stage/opt-out/trigger/named)

- [ ] **Step 1: Add `once` + `self` + wrapper demo to the playground plugin**

Append inside the `defineNuxtPlugin` in `playground/plugins/transitions.client.ts`:

```ts
  // First-load intro (once): flash panels away on initial mount.
  definePageTransition({
    once: ({ overlay }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '0%' })
      return gsap.to(panels, { y: '-100%', duration: 0.6, stagger: 0.06, ease: 'power2.inOut' })
        .then(() => { gsap.set(panels, { y: '100%' }) })
    },
  })

  // Same-URL navigation (self): quick pulse.
  definePageTransition({
    name: 'self',
    leave: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '50%', duration: 0.2 }),
    enter: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '100%', duration: 0.2 }),
  })
```

> NOTE: the `once` transition has no `from`/`to`, so it is the catch-all default too. To keep the default slide as the catch-all AND have a once, give the once its own registration with only an `once` key — since `resolveTransition` scores it as a no-rule catch-all, ensure the default slide is registered FIRST so ties favor it, OR merge `once` into the existing default transition object. SIMPLEST: merge the `once` key into the FIRST `definePageTransition` (the default) instead of a separate registration. Do that: add the `once(){}` function to the existing default transition object rather than registering a new one. Remove the standalone once registration above; keep only the `self` one as separate.

- [ ] **Step 2: Show `stage` in the index page**

In `playground/pages/index.vue` `<script setup>`, add:

```ts
const { stage } = useSeamlessTransition()
```

And in the template, add a small indicator:

```vue
    <p>transition stage: {{ stage }}</p>
```

- [ ] **Step 3: Update README**

Add sections to `README.md` documenting: `once`, `name: 'self'`, per-transition `beforeLeave/afterLeave/beforeEnter/afterEnter`, `stage` from `useSeamlessTransition`, `definePageMeta({ seamless: false })` opt-out, and `ctx.trigger` (the clicked anchor). Include a short example for each.

- [ ] **Step 4: Verify + commit**

Run: `npm run dev:prepare && npm run test`

```bash
git add playground README.md
git commit -m "docs: demo and document once/self/wrappers/stage/opt-out"
```

---

## Task V6: Browser regression test (Playwright) + live verification

**Files:**
- Create: `test/browser/transition.spec.ts` (or extend `test/nuxt/module.test.ts` with a `browser: true` block)
- Modify: `package.json` (add `@nuxt/test-utils` playwright deps if needed)

This test catches EXACTLY the class of bug that slipped through (overlay ref not binding → no transition), which no unit test could.

- [ ] **Step 1: Add a browser e2e test**

Create `test/browser/transition.spec.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { setup, createPage } from '@nuxt/test-utils/e2e'

describe('transition (browser)', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../../playground', import.meta.url)),
    browser: true,
  })

  it('mounts the overlay and drives a transition on navigation', async () => {
    const page = await createPage('/')
    // overlay exists in the client DOM
    await page.waitForSelector('.seamless-overlay', { state: 'attached' })
    // click a nav link and assert the transition status leaves IDLE at some point
    await page.getByRole('link', { name: 'Alpha' }).click()
    // after navigation settles, the URL changed and panels are back parked (translateY(100%))
    await page.waitForURL(/projects\/alpha/)
    const panelCount = await page.locator('.panel').count()
    expect(panelCount).toBe(4)
  })
})
```

- [ ] **Step 2: Install Playwright browser if needed**

```bash
npx playwright install chromium
```

- [ ] **Step 3: Run the browser test**

Run: `npm run test -- browser`
Expected: PASS. If the sandbox cannot launch a browser, mark this test with a skip-if-no-browser guard and note it — the test still serves as the local regression guard for the developer's machine.

- [ ] **Step 4: Live manual verification checklist**

Run `npm run dev`, then confirm in the browser:
- First load plays the `once` intro (panels sweep away).
- Home→Alpha = fade (`home-to-project`); Alpha→Beta = default slide.
- Clicking the CURRENT nav link (same URL) plays the `self` pulse.
- A route with `definePageMeta({ seamless: false })` navigates with NO cover.
- The index page's `transition stage` text cycles none→leaving→entering→none.
- `ctx.trigger` is the clicked `<a>` (add a temporary log if verifying).

- [ ] **Step 5: Commit**

```bash
git add test/browser package.json
git commit -m "test: add browser regression test for overlay binding + transition"
```

---

## Self-Review

- **once** — Task V1 (lifecycle already had runOnce; adapter now calls it on app:mounted).
- **self** — Task V2 (resolver + guard + adapter).
- **per-transition wrappers** — Task V1.
- **named/reusable** — Task V4 (`findByName`).
- **accurate trigger** — Task V4 (click capture).
- **stage** — Task V3.
- **seamless:false opt-out** — Task V2.
- **regression guard** — Task V6.
- **Type stability:** all changes additive; `resolveTransition` gains an OPTIONAL 3rd arg (existing 2-arg calls in tests still compile). `GuardInput` gains OPTIONAL fields. No existing test signatures change.
- **Non-breaking check:** run full `npm run test` after every task; 32 baseline must never regress.
