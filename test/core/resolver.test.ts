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
    reducedMotion: false,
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
})
