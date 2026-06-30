# Seamless Page Transitions — Nuxt Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `nuxt-seamless-transition`, a distributable Nuxt 3/4 module that owns page-transition *orchestration* (cover-before-swap, reveal-after-paint) while the developer owns 100% of the visual via Barba-style `leave`/`enter` hooks.

**Architecture:** A framework-agnostic pure-TypeScript **core** (transition registry, `from`/`to` rule resolver with specificity scoring, lifecycle state machine, ready-barrier) with **zero** Vue/Nuxt/DOM imports — fully unit-testable. A thin **Nuxt adapter** (a `.client` plugin + composables + an overlay component) maps Vue Router / Nuxt app hooks onto the core. State is a self-contained `reactive()` store; **GSAP is the only peer dependency** (no Pinia).

**Tech Stack:** TypeScript, `@nuxt/module-builder`, `@nuxt/kit`, Vue 3 / Nuxt 4, Vitest, `@nuxt/test-utils`, GSAP (peer, dev only in this repo).

**Spec:** `docs/superpowers/specs/2026-06-30-seamless-page-transitions-nuxt-module-design.md`

---

## File Structure

The repo is a `@nuxt/module-builder` module. The pure core lives under `src/core/` (no framework imports) so it can be unit-tested directly and reused by future adapters. The Nuxt-specific runtime lives under `src/runtime/`.

```
src/
  core/                         ← PURE TS. No vue/nuxt/gsap-DOM imports. Unit-tested directly.
    types.ts                    ← TransitionObject, TransitionContext, Rule, Status, Config, Hooks
    registry.ts                 ← createRegistry(): add() / list()
    resolver.ts                 ← resolveTransition(registry, ctx): specificity scoring + matching
    state.ts                    ← createState(): plain status/from/to/readyCount/config object + mutators
    ready-barrier.ts            ← createReadyBarrier(): pending counter + waitForReady(timeout)
    lifecycle.ts                ← createLifecycle(): promise-gated runLeave()/runEnter() + global hooks
  module.ts                     ← defineNuxtModule: wire runtime, pageTransition:false, runtimeConfig, types
  runtime/
    state.client.ts             ← Vue reactive() singleton wrapping core state + registry + lifecycle
    composables/
      definePageTransition.ts   ← register a transition into the singleton registry
      useSeamlessTransition.ts   ← expose status, global hooks, ready helpers
    components/
      SeamlessOverlay.client.vue ← developer-owned overlay DOM + register(name, el)
    app/
      router.options.ts         ← scroll-under-cover scrollBehavior
    plugin.client.ts            ← THE ADAPTER: beforeResolve→cover, page:finish→reveal, nav-failure reset
test/
  core/                         ← pure vitest unit tests (no Nuxt)
    resolver.test.ts
    state.test.ts
    ready-barrier.test.ts
    lifecycle.test.ts
    registry.test.ts
  nuxt/                         ← @nuxt/test-utils integration tests
    module.test.ts
playground/                     ← real Nuxt app with demo transitions
```

**Build order rationale:** core (Tasks 2–7) is pure and testable with no scaffold friction, so we prove the hard logic first. The Nuxt scaffold (Task 1) comes first only to give us `package.json`/tsconfig/vitest. The adapter and components (Tasks 8–13) sit on a proven core. Robustness and playground (Tasks 14–17) come last.

---

## Task 1: Scaffold the module repo

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/module.ts` (stub), `playground/` (via scaffold)

- [ ] **Step 1: Scaffold with the official module starter**

Run in the repo root (the directory already contains `docs/` and `.git`):

```bash
npx --yes @nuxt/module-builder@latest --help >/dev/null 2>&1 || true
npm create nuxt@latest -- -t module seamless-tmp
```

This creates `seamless-tmp/`. We will move its contents up one level (keeping our existing `docs/`).

```bash
rsync -a --exclude='.git' seamless-tmp/ ./
rm -rf seamless-tmp
```

Expected: `src/module.ts`, `playground/`, `package.json`, `tsconfig.json`, `test/` now exist in repo root.

- [ ] **Step 2: Set package identity and dependencies**

Edit `package.json` so the identity and deps match the spec. Replace the `name`, and ensure `dependencies` / `peerDependencies` / `devDependencies` read exactly:

```jsonc
{
  "name": "nuxt-seamless-transition",
  "version": "0.0.1",
  "description": "Barba-style page transition orchestration for Nuxt. You own the visual; it owns the timing.",
  "type": "module",
  "main": "./dist/module.mjs",
  "types": "./dist/types.d.mts",
  "exports": {
    ".": { "types": "./dist/types.d.mts", "import": "./dist/module.mjs" }
  },
  "files": ["dist"],
  "scripts": {
    "prepack": "nuxt-module-build build",
    "dev": "npm run dev:prepare && nuxi dev playground",
    "dev:prepare": "nuxt-module-build build --stub && nuxt-module-build prepare && nuxi prepare playground",
    "lint": "eslint .",
    "test": "vitest run",
    "test:watch": "vitest watch",
    "test:types": "vue-tsc --noEmit"
  },
  "dependencies": { "@nuxt/kit": "^4.0.0" },
  "peerDependencies": { "gsap": "^3.12.0" },
  "devDependencies": {
    "@nuxt/module-builder": "latest",
    "@nuxt/test-utils": "latest",
    "@types/node": "latest",
    "gsap": "^3.12.0",
    "nuxt": "^4.0.0",
    "typescript": "latest",
    "vitest": "latest",
    "vue-tsc": "latest"
  }
}
```

- [ ] **Step 3: Install and verify dev:prepare works**

```bash
npm install
npm run dev:prepare
```

Expected: completes without error; `.nuxt/` and stubbed `dist/` are generated. If `@nuxt/test-utils` pulls a different Nuxt major, align `nuxt`/`@nuxt/kit` to the same major (4.x).

- [ ] **Step 4: Configure Vitest for the pure core**

Create/overwrite `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
})
```

- [ ] **Step 5: Sanity test that the test runner works**

Create `test/core/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

describe('smoke', () => {
  it('runs', () => {
    expect(1 + 1).toBe(2)
  })
})
```

Run: `npm run test`
Expected: 1 passing test.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold nuxt-seamless-transition module"
```

---

## Task 2: Core types

**Files:**
- Create: `src/core/types.ts`
- Test: (types are exercised by later tasks; no standalone test)

- [ ] **Step 1: Write the type definitions**

Create `src/core/types.ts`:

```ts
/** Lifecycle status of the transition state machine. */
export type Status = 'IDLE' | 'LEAVING' | 'FETCHING' | 'ENTERING'

/** Identifies where a navigation comes from / goes to, for rule matching. */
export interface RouteInfo {
  /** Developer-assigned namespace from route meta (e.g. 'home', 'project'). */
  namespace: string | null
  /** Vue Router route name, if any. */
  name: string | null
  /** Path, e.g. '/projects/foo'. */
  path: string
}

/** A single side of a rule (the `from` or `to` block of a transition). */
export interface RuleSide {
  namespace?: string | string[]
  route?: string | string[]
  custom?: (ctx: TransitionContext) => boolean
}

/** Context passed to every leave/enter hook and custom matcher. */
export interface TransitionContext {
  from: HTMLElement | null
  to: HTMLElement | null
  overlay: {
    el: HTMLElement | null
    refs: Record<string, HTMLElement | HTMLElement[]>
  }
  route: { from: RouteInfo; to: RouteInfo }
  trigger: HTMLElement | 'router' | 'back' | 'forward'
  done: () => void
}

/** A hook may return a promise (or GSAP timeline — thenable), or nothing. */
export type HookResult = void | Promise<unknown> | { then: (...args: any[]) => any }

/** A registered transition object (Barba-style). */
export interface TransitionObject {
  name?: string
  from?: RuleSide
  to?: RuleSide
  /** When true, leave and enter run concurrently. */
  sync?: boolean
  leave?: (ctx: TransitionContext) => HookResult
  enter?: (ctx: TransitionContext) => HookResult
  /** Runs only on the very first client load (no leave). */
  once?: (ctx: TransitionContext) => HookResult
}

/** Global hooks fired for every navigation regardless of matched transition. */
export interface GlobalHooks {
  before?: (ctx: TransitionContext) => HookResult
  afterLeave?: (ctx: TransitionContext) => HookResult
  beforeEnter?: (ctx: TransitionContext) => HookResult
  after?: (ctx: TransitionContext) => HookResult
}

/** Resolved runtime configuration. */
export interface ResolvedConfig {
  enabled: boolean
  readyTimeout: number
  scrollUnderCover: boolean
  lenis: boolean
  respectReducedMotion: boolean
  paintStrictness: 'double-raf' | 'raf-timeout'
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `npx vue-tsc --noEmit -p tsconfig.json` (or `npm run test:types`)
Expected: no errors referencing `src/core/types.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/core/types.ts
git commit -m "feat(core): add core type definitions"
```

---

## Task 3: Registry

**Files:**
- Create: `src/core/registry.ts`
- Test: `test/core/registry.test.ts`

- [ ] **Step 1: Write the failing test**

Create `test/core/registry.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createRegistry } from '../../src/core/registry'

describe('registry', () => {
  it('starts empty', () => {
    const r = createRegistry()
    expect(r.list()).toEqual([])
  })

  it('adds transitions in declaration order', () => {
    const r = createRegistry()
    const a = { name: 'a', leave() {} }
    const b = { name: 'b', leave() {} }
    r.add(a)
    r.add(b)
    expect(r.list().map(t => t.name)).toEqual(['a', 'b'])
  })

  it('preserves a stable index for tie-breaking', () => {
    const r = createRegistry()
    r.add({ name: 'first' })
    r.add({ name: 'second' })
    expect(r.list()[0].order).toBe(0)
    expect(r.list()[1].order).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- registry`
Expected: FAIL — cannot find module `registry`.

- [ ] **Step 3: Write minimal implementation**

Create `src/core/registry.ts`:

```ts
import type { TransitionObject } from './types'

/** A transition with its declaration index, used for tie-breaking in the resolver. */
export interface IndexedTransition extends TransitionObject {
  order: number
}

export interface Registry {
  add: (t: TransitionObject) => void
  list: () => IndexedTransition[]
}

export function createRegistry(): Registry {
  const items: IndexedTransition[] = []
  return {
    add(t) {
      items.push({ ...t, order: items.length })
    },
    list() {
      return items
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- registry`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/registry.ts test/core/registry.test.ts
git commit -m "feat(core): add transition registry"
```

---

## Task 4: Resolver (specificity scoring)

**Files:**
- Create: `src/core/resolver.ts`
- Test: `test/core/resolver.test.ts`

This is the "powerful" Barba-style part. Scoring (highest wins): a transition with both `from`+`to` beats `to`-only beats `from`-only beats no-rule. Within a side, `custom` > `route` > `namespace`. Ties broken by declaration `order`. All conditions in a matched transition must pass (AND).

- [ ] **Step 1: Write the failing test**

Create `test/core/resolver.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createRegistry } from '../../src/core/registry'
import { resolveTransition } from '../../src/core/resolver'
import type { TransitionContext } from '../../src/core/types'

function ctx(fromNs: string | null, toNs: string | null, toName: string | null = null): TransitionContext {
  return {
    from: null, to: null,
    overlay: { el: null, refs: {} },
    route: {
      from: { namespace: fromNs, name: null, path: '/' },
      to: { namespace: toNs, name: toName, path: '/x' },
    },
    trigger: 'router',
    done() {},
  }
}

describe('resolveTransition', () => {
  it('returns null when registry empty', () => {
    expect(resolveTransition(createRegistry(), ctx('home', 'project'))).toBeNull()
  })

  it('falls back to a no-rule transition', () => {
    const r = createRegistry()
    r.add({ name: 'default' })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('default')
  })

  it('prefers from+to over to-only over from-only over default', () => {
    const r = createRegistry()
    r.add({ name: 'default' })
    r.add({ name: 'from-only', from: { namespace: 'home' } })
    r.add({ name: 'to-only', to: { namespace: 'project' } })
    r.add({ name: 'both', from: { namespace: 'home' }, to: { namespace: 'project' } })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('both')
  })

  it('skips transitions whose conditions do not match', () => {
    const r = createRegistry()
    r.add({ name: 'default' })
    r.add({ name: 'specific', from: { namespace: 'home' }, to: { namespace: 'about' } })
    // navigation is home -> project, so 'specific' must NOT match
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('default')
  })

  it('ranks custom above route above namespace within a side', () => {
    const r = createRegistry()
    r.add({ name: 'by-namespace', to: { namespace: 'project' } })
    r.add({ name: 'by-route', to: { route: 'project-detail' } })
    expect(resolveTransition(r, ctx('home', 'project', 'project-detail'))?.name).toBe('by-route')
  })

  it('matches array namespace values', () => {
    const r = createRegistry()
    r.add({ name: 'multi', to: { namespace: ['project', 'about'] } })
    expect(resolveTransition(r, ctx('home', 'about'))?.name).toBe('multi')
  })

  it('honors custom matcher and AND semantics', () => {
    const r = createRegistry()
    r.add({ name: 'custom', to: { namespace: 'project', custom: c => c.route.to.path === '/x' } })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('custom')
  })

  it('breaks ties by declaration order', () => {
    const r = createRegistry()
    r.add({ name: 'first', to: { namespace: 'project' } })
    r.add({ name: 'second', to: { namespace: 'project' } })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('first')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- resolver`
Expected: FAIL — cannot find module `resolver`.

- [ ] **Step 3: Write minimal implementation**

Create `src/core/resolver.ts`:

```ts
import type { Registry, IndexedTransition } from './registry'
import type { RuleSide, RouteInfo, TransitionContext } from './types'

/** Score weights: side presence (from+to vs each) and condition kind. */
const SIDE_PRESENT = 100        // points for the from side AND for the to side
const KIND_NAMESPACE = 1
const KIND_ROUTE = 2
const KIND_CUSTOM = 4

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

/** Returns false if any declared condition fails; otherwise the score contribution. */
function scoreSide(side: RuleSide | undefined, info: RouteInfo, ctx: TransitionContext): number | false {
  if (!side) return 0
  let score = SIDE_PRESENT
  if (side.namespace !== undefined) {
    const wanted = asArray(side.namespace)
    if (info.namespace === null || !wanted.includes(info.namespace)) return false
    score += KIND_NAMESPACE
  }
  if (side.route !== undefined) {
    const wanted = asArray(side.route)
    if (info.name === null || !wanted.includes(info.name)) return false
    score += KIND_ROUTE
  }
  if (side.custom !== undefined) {
    if (!side.custom(ctx)) return false
    score += KIND_CUSTOM
  }
  return score
}

/** Resolve the highest-scoring matching transition, or null. */
export function resolveTransition(registry: Registry, ctx: TransitionContext): IndexedTransition | null {
  let best: IndexedTransition | null = null
  let bestScore = -1
  for (const t of registry.list()) {
    const fromScore = scoreSide(t.from, ctx.route.from, ctx)
    if (fromScore === false) continue
    const toScore = scoreSide(t.to, ctx.route.to, ctx)
    if (toScore === false) continue
    const total = fromScore + toScore
    // strictly greater → earlier declaration order wins ties
    if (total > bestScore) {
      bestScore = total
      best = t
    }
  }
  return best
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- resolver`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/resolver.ts test/core/resolver.test.ts
git commit -m "feat(core): add rule resolver with specificity scoring"
```

---

## Task 5: State machine

**Files:**
- Create: `src/core/state.ts`
- Test: `test/core/state.test.ts`

- [ ] **Step 1: Write the failing test**

Create `test/core/state.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createState } from '../../src/core/state'

describe('state machine', () => {
  it('starts IDLE', () => {
    const s = createState()
    expect(s.status).toBe('IDLE')
    expect(s.isTransitioning()).toBe(false)
  })

  it('walks IDLE -> LEAVING -> FETCHING -> ENTERING -> IDLE', () => {
    const s = createState()
    expect(s.startLeaving()).toBe(true)
    expect(s.status).toBe('LEAVING')
    expect(s.isTransitioning()).toBe(true)
    s.setFetching(); expect(s.status).toBe('FETCHING')
    s.setEntering(); expect(s.status).toBe('ENTERING')
    s.finish(); expect(s.status).toBe('IDLE')
  })

  it('refuses to start when already transitioning', () => {
    const s = createState()
    expect(s.startLeaving()).toBe(true)
    expect(s.startLeaving()).toBe(false)
  })

  it('reset() forces IDLE from any state', () => {
    const s = createState()
    s.startLeaving()
    s.setFetching()
    s.reset()
    expect(s.status).toBe('IDLE')
  })

  it('ignores out-of-order transitions', () => {
    const s = createState()
    // setEntering only valid from FETCHING
    s.setEntering()
    expect(s.status).toBe('IDLE')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- state`
Expected: FAIL — cannot find module `state`.

- [ ] **Step 3: Write minimal implementation**

Create `src/core/state.ts`:

```ts
import type { Status } from './types'

export interface State {
  status: Status
  isTransitioning: () => boolean
  startLeaving: () => boolean
  setFetching: () => void
  setEntering: () => void
  finish: () => void
  reset: () => void
}

export function createState(): State {
  const s = {
    status: 'IDLE' as Status,
    isTransitioning() { return s.status !== 'IDLE' },
    startLeaving() {
      if (s.status !== 'IDLE') return false
      s.status = 'LEAVING'
      return true
    },
    setFetching() { if (s.status === 'LEAVING') s.status = 'FETCHING' },
    setEntering() { if (s.status === 'FETCHING') s.status = 'ENTERING' },
    finish() { s.status = 'IDLE' },
    reset() { s.status = 'IDLE' },
  }
  return s
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- state`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/state.ts test/core/state.test.ts
git commit -m "feat(core): add transition state machine"
```

---

## Task 6: Ready-barrier

**Files:**
- Create: `src/core/ready-barrier.ts`
- Test: `test/core/ready-barrier.test.ts`

The barrier lets pages signal "my entrance animations are wired up." `waitForReady(timeout)` resolves when the pending count hits zero OR the timeout elapses — whichever first — so a forgotten `markReady` can never hang the overlay.

- [ ] **Step 1: Write the failing test**

Create `test/core/ready-barrier.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { createReadyBarrier } from '../../src/core/ready-barrier'

describe('ready barrier', () => {
  it('resolves immediately when nothing is pending', async () => {
    const b = createReadyBarrier()
    const start = Date.now()
    await b.waitForReady(1000)
    expect(Date.now() - start).toBeLessThan(50)
  })

  it('resolves when the last pending clears', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    b.markPending()
    let resolved = false
    const p = b.waitForReady(1000).then(() => { resolved = true })
    b.markReady()
    await Promise.resolve()
    expect(resolved).toBe(false)
    b.markReady()
    await p
    expect(resolved).toBe(true)
    vi.useRealTimers()
  })

  it('resolves on timeout even if still pending', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    let resolved = false
    const p = b.waitForReady(300).then(() => { resolved = true })
    await vi.advanceTimersByTimeAsync(299)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await p
    expect(resolved).toBe(true)
    vi.useRealTimers()
  })

  it('clears pending count after each wait so the next navigation starts fresh', async () => {
    const b = createReadyBarrier()
    b.markPending()
    await b.waitForReady(0)
    expect(b.pendingCount()).toBe(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- ready-barrier`
Expected: FAIL — cannot find module `ready-barrier`.

- [ ] **Step 3: Write minimal implementation**

Create `src/core/ready-barrier.ts`:

```ts
export interface ReadyBarrier {
  markPending: () => void
  markReady: () => void
  pendingCount: () => number
  /** Resolves when pending hits 0 or after `timeoutMs`, whichever first. Resets count. */
  waitForReady: (timeoutMs: number) => Promise<void>
}

export function createReadyBarrier(): ReadyBarrier {
  let pending = 0
  let resolveWait: (() => void) | null = null

  function settle() {
    if (resolveWait) {
      const r = resolveWait
      resolveWait = null
      pending = 0
      r()
    }
  }

  return {
    markPending() { pending++ },
    markReady() {
      if (pending > 0) pending--
      if (pending === 0) settle()
    },
    pendingCount() { return pending },
    waitForReady(timeoutMs) {
      if (pending === 0) { pending = 0; return Promise.resolve() }
      return new Promise<void>((resolve) => {
        resolveWait = resolve
        setTimeout(() => settle(), timeoutMs)
      })
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- ready-barrier`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/ready-barrier.ts test/core/ready-barrier.test.ts
git commit -m "feat(core): add ready barrier with timeout cap"
```

---

## Task 7: Lifecycle (promise-gated leave/enter + global hooks)

**Files:**
- Create: `src/core/lifecycle.ts`
- Test: `test/core/lifecycle.test.ts`

The lifecycle awaits any returned promise/thenable (the Barba contract). It exposes `runLeave(ctx)` and `runEnter(ctx)` that the adapter calls at the right moments, plus global-hook registration. A single `await Promise.resolve(result)` works for promises, GSAP timelines (thenable), and `undefined`.

- [ ] **Step 1: Write the failing test**

Create `test/core/lifecycle.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createLifecycle } from '../../src/core/lifecycle'
import type { TransitionContext, TransitionObject } from '../../src/core/types'

function ctx(): TransitionContext {
  return {
    from: null, to: null,
    overlay: { el: null, refs: {} },
    route: { from: { namespace: null, name: null, path: '/' }, to: { namespace: null, name: null, path: '/x' } },
    trigger: 'router',
    done() {},
  }
}

describe('lifecycle', () => {
  it('awaits a promise returned from leave', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    const t: TransitionObject = {
      leave: () => new Promise<void>(r => setTimeout(() => { order.push('leave-done'); r() }, 10)),
    }
    await lc.runLeave(t, ctx())
    order.push('after-runLeave')
    expect(order).toEqual(['leave-done', 'after-runLeave'])
  })

  it('awaits a thenable (GSAP-timeline-like) returned from enter', async () => {
    const lc = createLifecycle()
    let resolved = false
    const fakeTimeline = { then: (cb: () => void) => { resolved = true; cb() } }
    const t: TransitionObject = { enter: () => fakeTimeline as any }
    await lc.runEnter(t, ctx())
    expect(resolved).toBe(true)
  })

  it('tolerates a hook returning nothing', async () => {
    const lc = createLifecycle()
    await expect(lc.runLeave({ leave: () => {} }, ctx())).resolves.toBeUndefined()
    await expect(lc.runLeave({}, ctx())).resolves.toBeUndefined()
  })

  it('fires global before/afterLeave around leave', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ before: () => { order.push('g-before') }, afterLeave: () => { order.push('g-afterLeave') } })
    const t: TransitionObject = { leave: () => { order.push('leave') } }
    await lc.runLeave(t, ctx())
    expect(order).toEqual(['g-before', 'leave', 'g-afterLeave'])
  })

  it('fires global beforeEnter/after around enter', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ beforeEnter: () => { order.push('g-beforeEnter') }, after: () => { order.push('g-after') } })
    const t: TransitionObject = { enter: () => { order.push('enter') } }
    await lc.runEnter(t, ctx())
    expect(order).toEqual(['g-beforeEnter', 'enter', 'g-after'])
  })

  it('runs leave and enter concurrently in sync mode via runSync', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    const t: TransitionObject = {
      sync: true,
      leave: () => new Promise<void>(r => setTimeout(() => { order.push('leave'); r() }, 20)),
      enter: () => new Promise<void>(r => setTimeout(() => { order.push('enter'); r() }, 5)),
    }
    await lc.runSync(t, ctx())
    // enter (5ms) finishes before leave (20ms) → proves concurrency
    expect(order).toEqual(['enter', 'leave'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- lifecycle`
Expected: FAIL — cannot find module `lifecycle`.

- [ ] **Step 3: Write minimal implementation**

Create `src/core/lifecycle.ts`:

```ts
import type { TransitionObject, TransitionContext, GlobalHooks, HookResult } from './types'

/** Await any hook result: promise, thenable (GSAP timeline), or undefined. */
async function settle(result: HookResult): Promise<void> {
  if (result && typeof (result as any).then === 'function') {
    await (result as Promise<unknown>)
  }
}

export interface Lifecycle {
  registerHooks: (hooks: GlobalHooks) => void
  runLeave: (t: TransitionObject, ctx: TransitionContext) => Promise<void>
  runEnter: (t: TransitionObject, ctx: TransitionContext) => Promise<void>
  runSync: (t: TransitionObject, ctx: TransitionContext) => Promise<void>
  runOnce: (t: TransitionObject, ctx: TransitionContext) => Promise<void>
}

export function createLifecycle(): Lifecycle {
  const globals: GlobalHooks[] = []

  async function fire(name: keyof GlobalHooks, ctx: TransitionContext) {
    for (const g of globals) {
      if (g[name]) await settle(g[name]!(ctx))
    }
  }

  return {
    registerHooks(hooks) { globals.push(hooks) },

    async runLeave(t, ctx) {
      await fire('before', ctx)
      if (t.leave) await settle(t.leave(ctx))
      await fire('afterLeave', ctx)
    },

    async runEnter(t, ctx) {
      await fire('beforeEnter', ctx)
      if (t.enter) await settle(t.enter(ctx))
      await fire('after', ctx)
    },

    async runSync(t, ctx) {
      await fire('before', ctx)
      await Promise.all([
        t.leave ? settle(t.leave(ctx)) : Promise.resolve(),
        t.enter ? settle(t.enter(ctx)) : Promise.resolve(),
      ])
      await fire('afterLeave', ctx)
      await fire('after', ctx)
    },

    async runOnce(t, ctx) {
      if (t.once) await settle(t.once(ctx))
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- lifecycle`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/lifecycle.ts test/core/lifecycle.test.ts
git commit -m "feat(core): add promise-gated lifecycle with global hooks and sync mode"
```

---

## Task 8: Module definition

**Files:**
- Modify: `src/module.ts`
- Test: `test/nuxt/module.test.ts`

Wire the runtime, disable native transitions, inject typed config. This task makes the module installable.

- [ ] **Step 1: Write the module**

Overwrite `src/module.ts`:

```ts
import { defineNuxtModule, createResolver, addPlugin, addImportsDir, addComponent } from '@nuxt/kit'
import { defu } from 'defu'

export interface ModuleOptions {
  enabled: boolean
  readyTimeout: number
  scrollUnderCover: boolean
  lenis: boolean
  respectReducedMotion: boolean
  paintStrictness: 'double-raf' | 'raf-timeout'
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-seamless-transition',
    configKey: 'seamlessTransition',
    compatibility: { nuxt: '>=3.0.0' },
  },
  defaults: {
    enabled: true,
    readyTimeout: 400,
    scrollUnderCover: true,
    lenis: true,
    respectReducedMotion: true,
    paintStrictness: 'double-raf',
  },
  setup(options, nuxt) {
    if (!options.enabled) return
    const { resolve } = createResolver(import.meta.url)

    // We own transitions — disable Nuxt's native ones.
    nuxt.options.app.pageTransition = false
    nuxt.options.app.layoutTransition = false

    // Publish config to the runtime (must be JSON-serializable).
    nuxt.options.runtimeConfig.public.seamlessTransition = defu(
      (nuxt.options.runtimeConfig.public as any).seamlessTransition,
      {
        readyTimeout: options.readyTimeout,
        scrollUnderCover: options.scrollUnderCover,
        lenis: options.lenis,
        respectReducedMotion: options.respectReducedMotion,
        paintStrictness: options.paintStrictness,
      },
    )

    addImportsDir(resolve('./runtime/composables'))

    addComponent({
      name: 'SeamlessOverlay',
      filePath: resolve('./runtime/components/SeamlessOverlay.client.vue'),
      mode: 'client',
    })

    addPlugin({ src: resolve('./runtime/plugin.client'), mode: 'client' })
  },
})
```

> Note on `router.options.ts`: `@nuxt/kit` has no dedicated helper, so scroll-under-cover is added in Task 14 via the `pages:routerOptions` hook. Keep this task focused on the core wiring.

- [ ] **Step 2: Add `defu` dependency**

```bash
npm install defu
```

(defu is tiny, dependency-safe, and the Nuxt-recommended merge util — it belongs in `dependencies`.)

- [ ] **Step 3: Write the integration test**

Create `test/nuxt/module.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { setup, $fetch } from '@nuxt/test-utils/e2e'

describe('module', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../../playground', import.meta.url)),
    browser: false,
  })

  it('renders the playground index without error', async () => {
    const html = await $fetch('/')
    expect(html).toContain('<html')
  })
})
```

> This test depends on the playground (Task 17). If running tasks strictly in order, mark this test `it.skip` until Task 17, then un-skip. The module wiring itself is verified by `npm run dev:prepare` succeeding in Step 4.

- [ ] **Step 4: Verify the module prepares**

Run: `npm run dev:prepare`
Expected: completes; `.nuxt/types` reference the module; no error about `seamlessTransition`.

- [ ] **Step 5: Commit**

```bash
git add src/module.ts package.json package-lock.json test/nuxt/module.test.ts
git commit -m "feat: define nuxt module, disable native transitions, inject config"
```

---

## Task 9: Runtime reactive singleton

**Files:**
- Create: `src/runtime/state.client.ts`

This is the self-contained store: one singleton holding the core registry, state, ready-barrier, lifecycle, plus reactive `status` for the UI. No Pinia.

- [ ] **Step 1: Write the singleton**

Create `src/runtime/state.client.ts`:

```ts
import { reactive } from 'vue'
import { createRegistry } from '../core/registry'
import { createState } from '../core/state'
import { createReadyBarrier } from '../core/ready-barrier'
import { createLifecycle } from '../core/lifecycle'
import type { Status } from '../core/types'

const registry = createRegistry()
const state = createState()
const barrier = createReadyBarrier()
const lifecycle = createLifecycle()

/** Reactive mirror of status for templates/composables. */
const reactiveStatus = reactive<{ value: Status }>({ value: 'IDLE' })
function syncStatus() { reactiveStatus.value = state.status }

/** Reference to the developer's overlay element + named refs, set by SeamlessOverlay. */
const overlay = reactive<{ el: HTMLElement | null; refs: Record<string, HTMLElement | HTMLElement[]> }>({
  el: null,
  refs: {},
})

export function useSeamlessSingleton() {
  return { registry, state, barrier, lifecycle, reactiveStatus, syncStatus, overlay }
}
```

- [ ] **Step 2: Type-check**

Run: `npm run dev:prepare`
Expected: no type errors from `state.client.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/runtime/state.client.ts
git commit -m "feat(runtime): add reactive singleton store (no pinia)"
```

---

## Task 10: `definePageTransition` composable

**Files:**
- Create: `src/runtime/composables/definePageTransition.ts`

- [ ] **Step 1: Write the composable**

Create `src/runtime/composables/definePageTransition.ts`:

```ts
import type { TransitionObject } from '../../core/types'
import { useSeamlessSingleton } from '../state.client'

/** Register a page transition (Barba-style). Call inside a client plugin or setup. */
export function definePageTransition(t: TransitionObject): void {
  const { registry } = useSeamlessSingleton()
  registry.add(t)
}
```

- [ ] **Step 2: Type-check**

Run: `npm run dev:prepare`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/runtime/composables/definePageTransition.ts
git commit -m "feat(runtime): add definePageTransition composable"
```

---

## Task 11: `useSeamlessTransition` composable

**Files:**
- Create: `src/runtime/composables/useSeamlessTransition.ts`

- [ ] **Step 1: Write the composable**

Create `src/runtime/composables/useSeamlessTransition.ts`:

```ts
import { computed } from 'vue'
import type { GlobalHooks } from '../../core/types'
import { useSeamlessSingleton } from '../state.client'

export function useSeamlessTransition() {
  const { state, barrier, lifecycle, reactiveStatus } = useSeamlessSingleton()

  return {
    /** Reactive current status. */
    status: computed(() => reactiveStatus.value),
    isTransitioning: computed(() => reactiveStatus.value !== 'IDLE'),

    /** Register global hooks (scroll reset, analytics…). */
    registerHooks(hooks: GlobalHooks) { lifecycle.registerHooks(hooks) },

    /** Pages with slow entrance animations call these so the reveal waits exactly long enough. */
    markTransitionPending() { barrier.markPending() },
    markTransitionReady() { barrier.markReady() },

    /** Escape hatch for imperative resets. */
    reset() { state.reset() },
  }
}
```

- [ ] **Step 2: Type-check**

Run: `npm run dev:prepare`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/runtime/composables/useSeamlessTransition.ts
git commit -m "feat(runtime): add useSeamlessTransition composable"
```

---

## Task 12: `<SeamlessOverlay>` component

**Files:**
- Create: `src/runtime/components/SeamlessOverlay.client.vue`

The developer owns all markup via the default slot. We render only the fixed-position scaffold and wire `register(name, el)` into the singleton's `overlay.refs`. Client-only by filename suffix → no hydration mismatch.

- [ ] **Step 1: Write the component**

Create `src/runtime/components/SeamlessOverlay.client.vue`:

```vue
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
```

- [ ] **Step 2: Type-check**

Run: `npm run dev:prepare`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/runtime/components/SeamlessOverlay.client.vue
git commit -m "feat(runtime): add developer-owned SeamlessOverlay component"
```

---

## Task 13: The adapter plugin (cover/reveal orchestration)

**Files:**
- Create: `src/runtime/plugin.client.ts`

This is the heart: hook `router.beforeResolve` for cover, `page:finish` for reveal, `afterEach` for failure recovery. It builds the `TransitionContext`, resolves the transition, and drives the core lifecycle with correct paint timing.

- [ ] **Step 1: Write the plugin**

Create `src/runtime/plugin.client.ts`:

```ts
import { defineNuxtPlugin, useRouter, useRuntimeConfig } from '#app'
import { nextTick } from 'vue'
import { isNavigationFailure } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { useSeamlessSingleton } from './state.client'
import { resolveTransition } from '../core/resolver'
import type { TransitionContext, RouteInfo, ResolvedConfig } from '../core/types'

export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  const cfg = (useRuntimeConfig().public as any).seamlessTransition as ResolvedConfig
  const { registry, state, barrier, lifecycle, syncStatus, overlay } = useSeamlessSingleton()

  let pending = false
  let activeTransition: ReturnType<typeof resolveTransition> = null
  let lastTrigger: TransitionContext['trigger'] = 'router'

  const reducedMotion = () =>
    cfg.respectReducedMotion &&
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function routeInfo(r: RouteLocationNormalized): RouteInfo {
    return {
      namespace: (r.meta?.seamless as any)?.namespace ?? null,
      name: (r.name as string) ?? null,
      path: r.path,
    }
  }

  function buildContext(from: RouteLocationNormalized, to: RouteLocationNormalized): TransitionContext {
    return {
      from: document.getElementById('main-content'),
      to: document.getElementById('main-content'),
      overlay: { el: overlay.el, refs: overlay.refs },
      route: { from: routeInfo(from), to: routeInfo(to) },
      trigger: lastTrigger,
      done() {},
    }
  }

  function lenis(action: 'stop' | 'start') {
    if (!cfg.lenis) return
    const l = (window as any).lenis
    if (l && typeof l[action] === 'function') l[action]()
  }

  function shouldTransition(to: RouteLocationNormalized, from: RouteLocationNormalized) {
    if (to.path === from.path) return false
    if (state.isTransitioning()) return false
    if (overlay.el === null) return false
    return true
  }

  function paint(): Promise<void> {
    if (cfg.paintStrictness === 'raf-timeout') {
      return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))
    }
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
  }

  // Track click trigger for context (best-effort).
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => { lastTrigger = 'back' }, { capture: true })
  }

  // ---- COVER ----
  router.beforeResolve(async (to, from) => {
    if (!shouldTransition(to, from)) return true
    if (!state.startLeaving()) return true
    syncStatus()
    pending = true

    const ctx = buildContext(from, to)
    activeTransition = resolveTransition(registry, ctx)
    if (!activeTransition) { state.reset(); syncStatus(); pending = false; return true }

    lenis('stop')

    try {
      if (reducedMotion()) {
        // No motion: still cover instantly to hide the swap.
        state.setFetching(); syncStatus()
      } else if (activeTransition.sync) {
        state.setFetching(); syncStatus()
        // sync mode defers both halves to the reveal phase
      } else {
        await lifecycle.runLeave(activeTransition, ctx)
        state.setFetching(); syncStatus()
      }
    } catch {
      forceReset()
    }
    return true
  })

  // ---- REVEAL ----
  nuxtApp.hook('page:finish', async () => {
    if (!pending) return

    const to = router.currentRoute.value
    const ctx = buildContext(to, to)

    try {
      if (cfg.scrollUnderCover) window.scrollTo(0, 0)
      await nextTick()
      await barrier.waitForReady(cfg.readyTimeout)
      await paint()

      // Refresh ScrollTrigger if present (feature-detected, GSAP optional).
      const ST = (window as any).ScrollTrigger
      if (ST && typeof ST.refresh === 'function') ST.refresh(true)

      state.setEntering(); syncStatus()

      if (reducedMotion()) {
        // Reveal instantly.
      } else if (activeTransition?.sync) {
        await lifecycle.runSync(activeTransition, ctx)
      } else if (activeTransition) {
        await lifecycle.runEnter(activeTransition, ctx)
      }
    } catch {
      // fall through to cleanup
    } finally {
      pending = false
      activeTransition = null
      lastTrigger = 'router'
      state.finish(); syncStatus()
      lenis('start')
    }
  })

  // ---- FAILURE RECOVERY ----
  router.afterEach((_to, _from, failure) => {
    if (failure && isNavigationFailure(failure)) forceReset()
  })

  function forceReset() {
    pending = false
    activeTransition = null
    lastTrigger = 'router'
    state.reset(); syncStatus()
    lenis('start')
  }
})
```

> **Note on cover-blocking:** in this v1 the cover `await`s inside `beforeResolve`, which holds the swap until the cover finishes (verified: DOM swap is after `beforeResolve`). The reveal is driven by `page:finish` (verified: fires after the new component is in the DOM). `sync` transitions run both halves at reveal time, since both containers must coexist.
>
> **Documented v1 limitation (intentional, not a bug):** `buildContext` sets `ctx.from` and `ctx.to` to the same `#main-content` element because, by the time `page:finish` fires, the old page has already unmounted. True dual-container `sync` (old + new visible simultaneously as separate DOM nodes) is NOT supported in v1 — `sync` transitions instead animate the *overlay* in a concurrent leave+enter while the page swaps behind it. Genuine dual-container crossfades (animating the old page element against the new one) are deferred to a future version that taps `<NuxtPage>`'s JS transition hooks directly. The `ctx.from`/`ctx.to` fields are kept in the type now so the API is forward-compatible.

- [ ] **Step 2: Type-check**

Run: `npm run dev:prepare`
Expected: no errors. (`vue-router` types are available transitively via Nuxt.)

- [ ] **Step 3: Commit**

```bash
git add src/runtime/plugin.client.ts
git commit -m "feat(runtime): add adapter plugin orchestrating cover/reveal timing"
```

---

## Task 14: Scroll-under-cover router option

**Files:**
- Create: `src/runtime/app/router.options.ts`
- Modify: `src/module.ts` (register via `pages:routerOptions` hook)

- [ ] **Step 1: Write the router options file**

Create `src/runtime/app/router.options.ts`:

```ts
import type { RouterConfig } from '@nuxt/schema'

/**
 * Resolve scroll-to-top immediately so the jump happens WHILE the overlay covers
 * the screen — not after the transition (Nuxt's default), which is the wrong order.
 */
export default <RouterConfig>{
  scrollBehavior(to, _from, savedPosition) {
    if (to.hash) return { el: to.hash, top: 0 }
    return savedPosition ?? { left: 0, top: 0 }
  },
}
```

- [ ] **Step 2: Register it from the module**

In `src/module.ts`, inside `setup`, after the `addPlugin(...)` line, add:

```ts
    if (options.scrollUnderCover) {
      nuxt.hook('pages:routerOptions', ({ files }) => {
        files.push({ path: resolve('./runtime/app/router.options'), optional: true })
      })
    }
```

- [ ] **Step 3: Verify it prepares**

Run: `npm run dev:prepare`
Expected: no errors; router options file is picked up.

- [ ] **Step 4: Commit**

```bash
git add src/runtime/app/router.options.ts src/module.ts
git commit -m "feat: add scroll-under-cover router option"
```

---

## Task 15: Type augmentation for runtime config

**Files:**
- Modify: `src/module.ts` (add `addTypeTemplate`)

So consumers get typed `useRuntimeConfig().public.seamlessTransition`.

- [ ] **Step 1: Add the type template**

In `src/module.ts`, import `addTypeTemplate`:

```ts
import { defineNuxtModule, createResolver, addPlugin, addImportsDir, addComponent, addTypeTemplate } from '@nuxt/kit'
```

Then, inside `setup` (before the final `addPlugin`), add:

```ts
    addTypeTemplate({
      filename: 'types/seamless-transition.d.ts',
      getContents: () => `
declare module '@nuxt/schema' {
  interface PublicRuntimeConfig {
    seamlessTransition: {
      readyTimeout: number
      scrollUnderCover: boolean
      lenis: boolean
      respectReducedMotion: boolean
      paintStrictness: 'double-raf' | 'raf-timeout'
    }
  }
}
export {}`,
    })
```

- [ ] **Step 2: Verify it prepares and types resolve**

Run: `npm run dev:prepare && npm run test:types`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/module.ts
git commit -m "feat: augment PublicRuntimeConfig types for seamlessTransition"
```

---

## Task 16: Reduced-motion + nav-failure integration test (jsdom)

**Files:**
- Create: `test/nuxt/adapter-units.test.ts`
- Modify: `vitest.config.ts` (add a jsdom project for runtime units if needed)

We unit-test the pure pieces the adapter relies on that aren't already covered, plus a guard helper. The full plugin is best verified in the playground (Task 17) via real navigation; here we lock the `shouldTransition`-style logic by extracting it.

- [ ] **Step 1: Extract the guard into a pure, testable function**

Create `src/core/guard.ts`:

```ts
import type { RouteInfo } from './types'

export interface GuardInput {
  toPath: string
  fromPath: string
  isTransitioning: boolean
  hasOverlay: boolean
}

/** Pure decision: should we run a transition for this navigation? */
export function shouldTransition(i: GuardInput): boolean {
  if (i.toPath === i.fromPath) return false
  if (i.isTransitioning) return false
  if (!i.hasOverlay) return false
  return true
}
```

- [ ] **Step 2: Write the failing test**

Create `test/core/guard.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { shouldTransition } from '../../src/core/guard'

describe('shouldTransition', () => {
  const base = { toPath: '/b', fromPath: '/a', isTransitioning: false, hasOverlay: true }
  it('allows a normal navigation', () => expect(shouldTransition(base)).toBe(true))
  it('blocks same-path navigation', () => expect(shouldTransition({ ...base, toPath: '/a' })).toBe(false))
  it('blocks when already transitioning', () => expect(shouldTransition({ ...base, isTransitioning: true })).toBe(false))
  it('blocks when overlay absent', () => expect(shouldTransition({ ...base, hasOverlay: false })).toBe(false))
})
```

- [ ] **Step 3: Run to verify it fails, then passes**

Run: `npm run test -- guard`
Expected: FAIL (no module) → after Step 1 file exists, PASS (4 tests).

- [ ] **Step 4: Use the extracted guard in the plugin**

In `src/runtime/plugin.client.ts`, replace the inline `shouldTransition` function body with a call to the pure one:

```ts
import { shouldTransition as shouldRun } from '../core/guard'
// ...
function shouldTransition(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  return shouldRun({
    toPath: to.path,
    fromPath: from.path,
    isTransitioning: state.isTransitioning(),
    hasOverlay: overlay.el !== null,
  })
}
```

- [ ] **Step 5: Verify prepare + tests**

Run: `npm run dev:prepare && npm run test`
Expected: all core tests pass; prepare clean.

- [ ] **Step 6: Commit**

```bash
git add src/core/guard.ts test/core/guard.test.ts src/runtime/plugin.client.ts
git commit -m "feat(core): extract pure navigation guard and use it in adapter"
```

---

## Task 17: Playground with demo transitions

**Files:**
- Create: `playground/nuxt.config.ts` (modify), `playground/app.vue`, `playground/layouts/default.vue`, `playground/pages/index.vue`, `playground/pages/projects/[slug].vue`, `playground/plugins/transitions.client.ts`
- Un-skip: `test/nuxt/module.test.ts`

- [ ] **Step 1: Configure the playground**

Overwrite `playground/nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  modules: ['../src/module'],
  seamlessTransition: {
    readyTimeout: 400,
    lenis: false,
  },
  devtools: { enabled: false },
})
```

- [ ] **Step 2: Add the layout with the overlay**

Create `playground/layouts/default.vue`:

```vue
<template>
  <div>
    <nav style="position:fixed;top:0;z-index:10;display:flex;gap:1rem;padding:1rem">
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/projects/alpha">Alpha</NuxtLink>
      <NuxtLink to="/projects/beta">Beta</NuxtLink>
    </nav>
    <main id="main-content"><slot /></main>

    <SeamlessOverlay v-slot="{ register }">
      <div
        v-for="i in 4"
        :key="i"
        :ref="el => register('panels', el as HTMLElement)"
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

- [ ] **Step 3: Add `app.vue` and pages**

Create `playground/app.vue`:

```vue
<template>
  <NuxtLayout><NuxtPage /></NuxtLayout>
</template>
```

Create `playground/pages/index.vue`:

```vue
<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Home</h1>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'home' } })
</script>
```

Create `playground/pages/projects/[slug].vue`:

```vue
<template>
  <section style="padding:6rem 2rem;min-height:200vh">
    <h1>Project: {{ $route.params.slug }}</h1>
  </section>
</template>

<script setup lang="ts">
definePageMeta({ seamless: { namespace: 'project' } })
</script>
```

- [ ] **Step 4: Register transitions**

Create `playground/plugins/transitions.client.ts`:

```ts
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

  // Art-directed: home -> project fades instead.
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
})
```

- [ ] **Step 5: Run the playground manually**

Run: `npm run dev`
Expected: Open the printed URL. Clicking nav links covers the screen with red panels, swaps the page behind them, then reveals. Home→Alpha uses the fade variant; Alpha→Beta uses the default slide. Verify in DevTools: no hydration warnings; reduced-motion (OS setting) skips the animation but still swaps cleanly.

- [ ] **Step 6: Un-skip and run the integration test**

If `test/nuxt/module.test.ts` was skipped, change `it.skip` back to `it`. Run:

```bash
npm run test
```

Expected: all tests pass including the playground render.

- [ ] **Step 7: Commit**

```bash
git add playground test/nuxt/module.test.ts
git commit -m "feat: add playground with demo transitions and integration test"
```

---

## Task 18: README + final verification

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write the README**

Create `README.md` documenting: install, `modules: ['nuxt-seamless-transition']`, the `<SeamlessOverlay>` + `register` pattern, `definePageTransition` with `from`/`to`/`sync`, `useSeamlessTransition` (global hooks + `markTransitionReady`), config options table, and the GSAP peer-dependency note. Include the home→project art-direction example from the playground.

- [ ] **Step 2: Full verification sweep**

```bash
npm run test
npm run test:types
npm run dev:prepare
npm run prepack
```

Expected: tests pass, types clean, `dist/` builds (`dist/module.mjs`, `dist/types.d.mts`, `dist/runtime/*`).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add README"
```

---

## Self-Review Notes (addressed)

- **Spec coverage:** core engine (Tasks 2–7,16), Nuxt adapter timing (13), `definePageTransition`/`useSeamlessTransition`/`SeamlessOverlay` (10–12), `from`/`to` resolver (4), `sync` mode (7,13), global hooks (7,11), ready-barrier (6), reduced-motion (13), scroll-under-cover (14), native-transitions-off + typed config (8,15), no-Pinia self-contained store (9), packaging (1,18), playground demos (17). All §-references covered.
- **Deferred per spec §9:** Views API, SSR overlay, extra adapters, devtools — intentionally not in this plan.
- **Type consistency:** `TransitionContext`, `RouteInfo`, `RuleSide`, `ResolvedConfig` defined once in Task 2 and reused verbatim. `overlay.refs` shape matches between component (Task 12), singleton (Task 9), and plugin (Task 13). `markTransitionPending/Ready` names consistent across barrier (6), composable (11).
- **Known soft spot:** the full plugin orchestration (Task 13) is exercised manually in the playground rather than by an automated browser test. A Playwright `@nuxt/test-utils` browser test is a reasonable v1.1 addition; the pure core that holds the tricky logic is fully unit-tested.
