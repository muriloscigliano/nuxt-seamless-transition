import { describe, it, expect } from 'vitest'
import { shouldTransition } from '../../src/core/guard'

describe('shouldTransition', () => {
  const base = { toPath: '/b', fromPath: '/a', isTransitioning: false, hasOverlay: true }
  it('allows a normal navigation', () => expect(shouldTransition(base)).toBe(true))
  it('blocks same-path navigation', () => expect(shouldTransition({ ...base, toPath: '/a' })).toBe(false))
  it('blocks when already transitioning', () => expect(shouldTransition({ ...base, isTransitioning: true })).toBe(false))
  it('blocks when overlay absent', () => expect(shouldTransition({ ...base, hasOverlay: false })).toBe(false))
  it('blocks when the target route opts out (seamless:false)', () =>
    expect(shouldTransition({ ...base, optedOut: true })).toBe(false))
  it('allows same-path when a self transition is permitted', () =>
    expect(shouldTransition({ ...base, toPath: '/a', allowSelf: true })).toBe(true))
})
