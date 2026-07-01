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
      if (t.beforeLeave) await settle(t.beforeLeave(ctx))
      let err: unknown = null
      try {
        if (t.leave) await settle(t.leave(ctx))
      } catch (e) { err = e }
      // Teardown always runs. A throwing teardown must not mask the original
      // leave error — that's the one the developer needs to see.
      try {
        if (t.afterLeave) await settle(t.afterLeave(ctx))
        await fire('afterLeave', ctx)
      } catch (teardownErr) { if (!err) err = teardownErr }
      if (err) throw err
    },

    async runEnter(t, ctx) {
      await fire('beforeEnter', ctx)
      if (t.beforeEnter) await settle(t.beforeEnter(ctx))
      let err: unknown = null
      try {
        if (t.enter) await settle(t.enter(ctx))
      } catch (e) { err = e }
      try {
        if (t.afterEnter) await settle(t.afterEnter(ctx))
        await fire('after', ctx)
      } catch (teardownErr) { if (!err) err = teardownErr }
      if (err) throw err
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
