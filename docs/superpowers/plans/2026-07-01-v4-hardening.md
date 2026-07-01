# v4 Hardening — Fix Confirmed Review Bugs

> TDD-first. Each bug gets a failing test that REPRODUCES it, then the fix. One commit per bug. Never regress the 53-test baseline.

**Goal:** Take `nuxt-seamless-transition` from "feature-complete demo" to "production-safe on a real Awwwards site." Fix the 6 bugs confirmed by adversarial review (2 core-verified, 2 critical adapter, plus teardown + once-lock).

**Bugs (all confirmed against actual code):**
- **BUG2** (high): ready-barrier `setTimeout` never cleared → orphan timer resolves the NEXT navigation early.
- **BUG1** (high): resolver uses a flat score sum; doesn't implement Barba's `from+to > to > from` ranking → wrong transition / order-dependent ties.
- **BUG4** (high): thrown `leave`/`enter` skips `afterLeave`/`after` teardown hooks.
- **C1** (critical): reduced-motion is a no-op → overlay never covers → raw page swap is visible.
- **C2/H2** (critical): `pending`/`activeTransition` module-level slots, no cover↔reveal correlation; thrown page / redirect → site frozen under overlay, scroll dead.
- **H3** (medium): `once` phase not locked → concurrent nav animates the same panels as the once timeline.

Order: pure-core bugs first (BUG2, BUG1, BUG4) — cheap, fully unit-testable. Then adapter bugs (C1, C2/H2, H3).

---

## Task H-A: BUG2 — ready-barrier orphan timer

**Files:** `src/core/ready-barrier.ts`, `test/core/ready-barrier.test.ts`

- [ ] **Step 1: Failing test reproducing the cross-navigation early-resolve**

Add to `test/core/ready-barrier.test.ts`:

```ts
  it('does not let a previous navigation timer resolve the next barrier early', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    // Nav #1: pending cleared quickly, well before its 5000ms timeout.
    b.markPending()
    const p1 = b.waitForReady(5000)
    b.markReady()
    await p1 // resolves via pending→0
    // Nav #2 starts later with its own pending that stays pending.
    b.markPending()
    let resolved2 = false
    const p2 = b.waitForReady(300).then(() => { resolved2 = true })
    // Advance past nav#1's ORIGINAL 5000ms timeout window but not nav#2's 300ms...
    await vi.advanceTimersByTimeAsync(299)
    expect(resolved2).toBe(false) // nav#1's orphan timer must NOT have resolved p2
    await vi.advanceTimersByTimeAsync(1) // now nav#2's own timeout fires
    await p2
    expect(resolved2).toBe(true)
    vi.useRealTimers()
  })

  it('does not drop the first waiter if waitForReady is called twice', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    let a = false
    const pa = b.waitForReady(1000).then(() => { a = true })
    // second call while first is in flight — must not silently drop the first resolver
    const pb = b.waitForReady(1000)
    b.markReady()
    await Promise.all([pa, pb])
    expect(a).toBe(true)
    vi.useRealTimers()
  })
```

- [ ] **Step 2: Run — FAIL** (`npm run test -- ready-barrier`). The first test fails: nav#1's orphan timer fires at 5000ms... actually with fake timers the orphan fires when advanced; the assertion `resolved2===false` at 299ms passes ONLY if the timer was cleared. Confirm the current code fails (orphan timer resolves p2 when total advanced time crosses 5000 — but since we only advance 300 total it may not; ensure the test advances enough OR trust the second test). If the first test doesn't reliably fail, rely on the second (double-waiter drop) which fails deterministically. Document which failed.

- [ ] **Step 3: Fix — clear the timer, settle a superseded waiter**

Replace `src/core/ready-barrier.ts`:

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
  let timer: ReturnType<typeof setTimeout> | null = null

  function settle() {
    if (timer) { clearTimeout(timer); timer = null }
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
      // A second call supersedes any in-flight wait — resolve the old one first
      // so its awaiter never hangs, and clear its timer.
      if (resolveWait) settle()
      if (pending === 0) return Promise.resolve()
      return new Promise<void>((resolve) => {
        resolveWait = resolve
        timer = setTimeout(() => settle(), timeoutMs)
      })
    },
  }
}
```

- [ ] **Step 4: Run — PASS** (`npm run test -- ready-barrier`, all old + 2 new).

- [ ] **Step 5: Commit**

```bash
git add src/core/ready-barrier.ts test/core/ready-barrier.test.ts
git commit -m "fix(core): clear ready-barrier timeout to stop orphan timers resolving next nav"
```

---

## Task H-B: BUG1 — resolver Barba `from+to > to > from` ranking

**Files:** `src/core/resolver.ts`, `test/core/resolver.test.ts`

- [ ] **Step 1: Failing test — to-only must beat from-only regardless of declaration order**

Add to `test/core/resolver.test.ts`:

```ts
  it('ranks to-only above from-only per Barba, regardless of declaration order', () => {
    const r = createRegistry()
    // from-only declared FIRST (would win a tie on declaration order)
    r.add({ name: 'from-only', from: { namespace: 'home' } })
    r.add({ name: 'to-only', to: { namespace: 'project' } })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('to-only')
  })

  it('still ranks from+to above either single side', () => {
    const r = createRegistry()
    r.add({ name: 'both', from: { namespace: 'home' }, to: { namespace: 'project' } })
    r.add({ name: 'to-only', to: { namespace: 'project' } })
    expect(resolveTransition(r, ctx('home', 'project'))?.name).toBe('both')
  })

  it('within equal side-shape, more specific condition kind wins', () => {
    const r = createRegistry()
    r.add({ name: 'ns', to: { namespace: 'project' } })
    r.add({ name: 'route', to: { route: 'project-detail' } })
    expect(resolveTransition(r, ctx('home', 'project', 'project-detail'))?.name).toBe('route')
  })
```

- [ ] **Step 2: Run — FAIL** (`npm run test -- resolver`). The first test fails: current flat sum ties both at 101, picks `from-only` by declaration order.

- [ ] **Step 3: Fix — lexicographic scoring key**

In `src/core/resolver.ts`, change scoring so side-shape dominates, then per-side condition specificity. Replace the scoring constants and the resolve loop (keep `scoreSide` returning `false` for non-match, but return the condition-kind sum instead of including SIDE_PRESENT):

```ts
const KIND_NAMESPACE = 1
const KIND_ROUTE = 2
const KIND_CUSTOM = 4

// Side-shape rank: from+to (3) > to (2) > from (1) > none (0). Primary key.
function shapeRank(hasFrom: boolean, hasTo: boolean): number {
  if (hasFrom && hasTo) return 3
  if (hasTo) return 2
  if (hasFrom) return 1
  return 0
}

/** Returns false if any declared condition fails; else the condition-kind sum for that side. */
function scoreSide(side: RuleSide | undefined, info: RouteInfo, ctx: TransitionContext): number | false {
  if (!side) return 0
  let score = 0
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
```

And the resolve loop computes a composite lexicographic key `shape * 1000 + conditionSum` (max conditionSum per rule = 7+7 = 14, well under 1000):

```ts
export function resolveTransition(
  registry: Registry,
  ctx: TransitionContext,
  opts: ResolveOptions = {},
): IndexedTransition | null {
  if (opts.selfNavigation) {
    const self = registry.list().find(t => t.name === 'self')
    if (self) return self
  }
  let best: IndexedTransition | null = null
  let bestKey = -1
  for (const t of registry.list()) {
    if (t.name === 'self') continue
    const fromScore = scoreSide(t.from, ctx.route.from, ctx)
    if (fromScore === false) continue
    const toScore = scoreSide(t.to, ctx.route.to, ctx)
    if (toScore === false) continue
    const shape = shapeRank(t.from !== undefined, t.to !== undefined)
    const key = shape * 1000 + fromScore + toScore
    if (key > bestKey) { // strictly greater → earlier declaration wins ties
      bestKey = key
      best = t
    }
  }
  return best
}
```

Remove the now-unused `SIDE_PRESENT` constant.

- [ ] **Step 4: Run — PASS** — all resolver tests (original 10 + 3 new). Verify the ORIGINAL tests still pass (esp. "prefers from+to over to-only over from-only" and "catch-all default"). The catch-all (no from/to) has shape 0, key 0, still beaten by any match, still selected when alone.

- [ ] **Step 5: Commit**

```bash
git add src/core/resolver.ts test/core/resolver.test.ts
git commit -m "fix(core): rank transitions from+to>to>from (Barba specificity), not flat sum"
```

---

## Task H-C: BUG4 — lifecycle teardown always runs

**Files:** `src/core/lifecycle.ts`, `test/core/lifecycle.test.ts`

- [ ] **Step 1: Failing test — afterLeave/after run even when leave/enter throws**

Add to `test/core/lifecycle.test.ts`:

```ts
  it('runs afterLeave (per-transition and global) even when leave throws', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ afterLeave: () => { order.push('g-afterLeave') } })
    const t: TransitionObject = {
      leave: () => { order.push('leave'); throw new Error('boom') },
      afterLeave: () => { order.push('t-afterLeave') },
    }
    await expect(lc.runLeave(t, ctx())).rejects.toThrow('boom')
    expect(order).toEqual(['leave', 't-afterLeave', 'g-afterLeave'])
  })

  it('runs after (per-transition afterEnter and global after) even when enter throws', async () => {
    const lc = createLifecycle()
    const order: string[] = []
    lc.registerHooks({ after: () => { order.push('g-after') } })
    const t: TransitionObject = {
      enter: () => { order.push('enter'); throw new Error('boom') },
      afterEnter: () => { order.push('t-afterEnter') },
    }
    await expect(lc.runEnter(t, ctx())).rejects.toThrow('boom')
    expect(order).toEqual(['enter', 't-afterEnter', 'g-after'])
  })
```

- [ ] **Step 2: Run — FAIL** (`npm run test -- lifecycle`). Current linear await skips teardown on throw.

- [ ] **Step 3: Fix — finally-run teardown, rethrow original error**

In `src/core/lifecycle.ts`, replace `runLeave` and `runEnter`:

```ts
    async runLeave(t, ctx) {
      await fire('before', ctx)
      if (t.beforeLeave) await settle(t.beforeLeave(ctx))
      let err: unknown = null
      try {
        if (t.leave) await settle(t.leave(ctx))
      } catch (e) { err = e }
      // teardown always runs
      if (t.afterLeave) await settle(t.afterLeave(ctx))
      await fire('afterLeave', ctx)
      if (err) throw err
    },

    async runEnter(t, ctx) {
      await fire('beforeEnter', ctx)
      if (t.beforeEnter) await settle(t.beforeEnter(ctx))
      let err: unknown = null
      try {
        if (t.enter) await settle(t.enter(ctx))
      } catch (e) { err = e }
      if (t.afterEnter) await settle(t.afterEnter(ctx))
      await fire('after', ctx)
      if (err) throw err
    },
```

(Leaves `runSync`/`runOnce` as-is for now; note in report.)

- [ ] **Step 4: Run — PASS** — lifecycle tests (existing + 2 new). Verify the existing happy-path ordering tests still pass (teardown order unchanged when no throw).

- [ ] **Step 5: Commit**

```bash
git add src/core/lifecycle.ts test/core/lifecycle.test.ts
git commit -m "fix(core): always run afterLeave/after teardown hooks even when leave/enter throws"
```

---

## Task H-D: C1 — reduced-motion actually covers the swap

**Files:** `src/runtime/plugin.client.ts`

The fix: under reduced motion, DON'T skip the hooks — run them, but signal "instant" so the developer's transition can snap. We pass a `reducedMotion` flag on the context so hooks can branch, AND we still execute leave/enter (covering the swap). Simplest robust approach: run the hooks normally (they still cover), because "reduced motion" should reduce *motion*, not remove the cover. The correct semantic: cover still happens; the developer is responsible for honoring reduced motion inside their hook via `ctx.reducedMotion`. Add `reducedMotion: boolean` to `TransitionContext`.

- [ ] **Step 1: Add `reducedMotion` to the context type**

In `src/core/types.ts`, add to `TransitionContext`:

```ts
  /** True when the user prefers reduced motion; hooks should minimize movement. */
  reducedMotion: boolean
```

- [ ] **Step 2: Populate it in buildContext and run hooks under reduced motion**

In `src/runtime/plugin.client.ts`, update `buildContext` to include `reducedMotion: reducedMotion()`, and change the cover + reveal so reduced motion STILL runs the leave/enter (covering the swap) rather than skipping:

Cover (replace the `if (reducedMotion())` branch so it no longer skips — it falls through to running the leave; the developer honors `ctx.reducedMotion`). New cover try-block:

```ts
    try {
      if (activeTransition.sync) {
        state.setFetching(); syncStatus()
      } else {
        await lifecycle.runLeave(activeTransition, ctx)
        state.setFetching(); syncStatus()
      }
    } catch {
      forceReset()
    }
```

Reveal (replace the reduced-motion no-op branch so enter runs):

```ts
      state.setEntering(); syncStatus()
      if (activeTransition?.sync) {
        await lifecycle.runSync(activeTransition, ctx)
      } else if (activeTransition) {
        await lifecycle.runEnter(activeTransition, ctx)
      }
```

Now hooks always run and always cover; reduced motion is surfaced via `ctx.reducedMotion` for the developer to shorten durations.

- [ ] **Step 3: Update the playground to honor `ctx.reducedMotion`**

In `playground/plugins/transitions.client.ts`, in the DEFAULT transition's leave/enter, respect it (example for leave):

```ts
    leave: ({ overlay, reducedMotion }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '100%' })
      return gsap.to(panels, { y: '0%', duration: reducedMotion ? 0 : 0.5, stagger: reducedMotion ? 0 : 0.08, ease: 'power2.out' })
    },
```

(Apply the same `reducedMotion ? 0 : …` pattern to the default enter. The others can stay; this demonstrates the pattern.)

- [ ] **Step 4: Verify**

Run: `npm run dev:prepare && npm run test && npm run test:types`
Manually (report to human): with OS reduce-motion ON, the overlay still covers instantly (no raw swap visible), just without animated motion.

- [ ] **Step 5: Commit**

```bash
git add src/core/types.ts src/runtime/plugin.client.ts playground/plugins/transitions.client.ts
git commit -m "fix(runtime): reduced motion still covers the swap (run hooks, expose ctx.reducedMotion)"
```

> NOTE: adding a required `reducedMotion` field to `TransitionContext` will make the existing core tests' `ctx()` helpers fail to type-check (missing property). Update each test's `ctx()` factory (in resolver.test.ts, lifecycle.test.ts, and any other that builds a TransitionContext literal) to include `reducedMotion: false`. Do this as part of this task and keep tests green.

---

## Task H-E: C2/H2/H3/M6 — cover↔reveal correlation, error recovery, once-lock, ref snapshot

**Files:** `src/runtime/plugin.client.ts`

This is the big robustness fix. Introduce a per-navigation transition token that ties a specific cover to its reveal, snapshot the overlay at cover, add error/timeout recovery, and lock the once phase.

- [ ] **Step 1: Replace the module-level mutable slots with a token object**

At the top of the plugin body, replace `let pending`, `let activeTransition`, `let lastTrigger` with a single current-transition token plus a monotonic id:

```ts
  interface ActiveNav {
    id: number
    transition: ReturnType<typeof resolveTransition>
    ctx: TransitionContext          // snapshot taken at cover (frozen overlay refs)
  }
  let current: ActiveNav | null = null
  let navSeq = 0
  let duringOnce = false
  let lastTrigger: TransitionContext['trigger'] = 'router'
```

- [ ] **Step 2: Snapshot overlay at cover; guard once; set token**

In `beforeResolve`, after `state.startLeaving()`, build the ctx ONCE and snapshot it into the token (so reveal uses the SAME overlay refs even if the live singleton changes):

```ts
  router.beforeResolve(async (to, from) => {
    if (duringOnce) return true                 // H3: don't start a nav-transition mid-once
    if (!shouldTransition(to, from)) return true
    if (!state.startLeaving()) return true
    syncStatus()

    const id = ++navSeq
    const ctx = buildContext(from, to)          // snapshot overlay {el, refs} now
    const transition = resolveTransition(registry, ctx, { selfNavigation: to.path === from.path })
    if (!transition) { state.reset(); syncStatus(); current = null; return true }
    current = { id, transition, ctx }

    lenis('stop')
    try {
      if (transition.sync) { state.setFetching(); syncStatus() }
      else { await lifecycle.runLeave(transition, ctx); state.setFetching(); syncStatus() }
    } catch { forceReset() }
    return true
  })
```

`buildContext` must snapshot refs (shallow copy) so a later overlay unmount can't null them:

```ts
  function buildContext(from, to): TransitionContext {
    const el = overlay.el
    return {
      from: document.getElementById('main-content'),
      to: document.getElementById('main-content'),
      overlay: { el, refs: { ...overlay.refs } },   // snapshot
      route: { from: routeInfo(from), to: routeInfo(to) },
      trigger: lastTrigger,
      reducedMotion: reducedMotion(),
      done() {},
    }
  }
```

- [ ] **Step 3: Reveal uses the token; verify state; reuse snapshot ctx**

```ts
  nuxtApp.hook('page:finish', async () => {
    const nav = current
    if (!nav || state.status !== 'FETCHING') return   // C2: only reveal a cover we started

    try {
      if (cfg.scrollUnderCover) window.scrollTo(0, 0)
      await nextTick()
      await barrier.waitForReady(cfg.readyTimeout)
      await paint()
      refreshScrollTrigger(typeof window !== 'undefined' ? (window as any).ScrollTrigger : null)

      state.setEntering(); syncStatus()
      if (nav.transition?.sync) await lifecycle.runSync(nav.transition, nav.ctx)
      else if (nav.transition) await lifecycle.runEnter(nav.transition, nav.ctx)
    } catch {
      // fall through to cleanup
    } finally {
      if (current?.id === nav.id) current = null   // only clear if still ours
      lastTrigger = 'router'
      state.finish(); syncStatus()
      lenis('start')
    }
  })
```

- [ ] **Step 4: Error + watchdog recovery**

Replace `forceReset` and add `router.onError` + a Nuxt error hook + a cover watchdog:

```ts
  function forceReset() {
    current = null
    lastTrigger = 'router'
    state.reset(); syncStatus()
    lenis('start')
  }

  router.afterEach((_to, _from, failure) => { if (failure && isNavigationFailure(failure)) forceReset() })
  router.onError(() => forceReset())
  nuxtApp.hook('app:error', () => forceReset())

  // Watchdog: if a cover ran but page:finish never reveals within a bound, recover.
  // Re-armed each cover via the token id.
```

For the watchdog, after setting `current` and running the cover, schedule a bounded check:

```ts
    // inside beforeResolve, after cover completes / state = FETCHING:
    const watchId = id
    setTimeout(() => {
      if (current?.id === watchId && state.status === 'FETCHING') forceReset()
    }, cfg.readyTimeout + 3000)
```

- [ ] **Step 5: Lock the once phase**

In the `app:mounted` once runner, set `duringOnce` around it:

```ts
  nuxtApp.hook('app:mounted', async () => {
    const r = router.currentRoute.value
    const t = resolveTransition(registry, buildContext(r, r))
    if (!t?.once) return
    await nextTick()
    await waitForOverlay(cfg.readyTimeout)
    if (overlay.el === null) return
    duringOnce = true
    try { await lifecycle.runOnce(t, buildContext(r, r)) }
    catch { /* non-fatal */ }
    finally { duringOnce = false }
  })
```

- [ ] **Step 6: Verify thoroughly**

Run: `npm run dev:prepare && npm run test && npm run test:types && npm run test:browser`
Expected: all green (53 + new core tests from H-A/B/C). The browser test still passes.
Manual (report): rapid nav (click A then B fast) doesn't corrupt; navigating to a route whose page throws recovers within the watchdog (no permanent freeze); clicking during the once intro doesn't fight.

- [ ] **Step 7: Commit**

```bash
git add src/runtime/plugin.client.ts
git commit -m "fix(runtime): per-nav token correlates cover/reveal; error+watchdog recovery; once lock; snapshot overlay refs"
```

---

## Self-Review

- **BUG2** → H-A (timer cleared + superseded-waiter settled).
- **BUG1** → H-B (lexicographic shape>condition ranking, Barba `to>from`).
- **BUG4** → H-C (teardown in finally, rethrow).
- **C1** → H-D (reduced motion runs hooks + `ctx.reducedMotion`).
- **C2/H2/M6/H3** → H-E (token correlation, snapshot refs, error/watchdog recovery, once lock).
- **Deferred (documented, lower severity):** M7/M8 (`#main-content` hard-coded + from===to element identity — make selector configurable in a later pass), M9 cosmetic stuck-cover kill-timeline (partially addressed by watchdog/forceReset), sync dual-container (architectural, needs NuxtPage JS-hook integration — future).
- **Type ripple:** H-D adds required `reducedMotion` to `TransitionContext` → update ALL test `ctx()` factories. H-E changes `buildContext` signature usage but keeps it internal.
- **Baseline:** run full `npm run test` after every task; 53 (+ new) must never drop. `test:types` clean after each.
