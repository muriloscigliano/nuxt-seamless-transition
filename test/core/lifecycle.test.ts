import { describe, it, expect } from 'vitest'
import { createLifecycle } from '../../src/core/lifecycle'
import type { TransitionContext, TransitionObject } from '../../src/core/types'

function ctx(): TransitionContext {
  return {
    from: null, to: null,
    overlay: { el: null, refs: {} },
    route: { from: { namespace: null, name: null, path: '/' }, to: { namespace: null, name: null, path: '/x' } },
    trigger: 'router',
    reducedMotion: false,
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

  it('surfaces the original leave error even when a teardown hook also throws', async () => {
    const lc = createLifecycle()
    const t: TransitionObject = {
      leave: () => { throw new Error('original') },
      afterLeave: () => { throw new Error('teardown') },
    }
    // The original animation error must win, not the teardown error.
    await expect(lc.runLeave(t, ctx())).rejects.toThrow('original')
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
